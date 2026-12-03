// Node 22+. Preview is the default. Publication is one immutable row per KST week.
import { writeFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";

const env = process.env;
const publish = process.argv.includes("--publish");
const db = env.SUPABASE_URL;
const headers = {
  apikey: env.SUPABASE_SERVICE_KEY,
  Authorization: "Bearer " + env.SUPABASE_SERVICE_KEY,
};
const endpoint = "/rest/v1/";
function week() {
  const d = new Date(Date.now() + 9 * 3600000);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}
const edition = week();
async function json(url, opts = {}, allowMissing = false) {
  for (let n = 0; n < 5; n++) {
    let res;
    try {
      res = await fetch(url, { ...opts, signal: AbortSignal.timeout(20000) });
    } catch {
      if (n === 4) throw Error("Network unavailable: " + new URL(url).hostname);
    }
    if (res?.ok)
      return res.status === 204 || res.headers.get("content-length") === "0"
        ? null
        : res.json();
    if (allowMissing && res?.status === 404) return null;
    if (res && res.status !== 429 && res.status < 500)
      throw Error("HTTP " + res.status + " " + new URL(url).pathname);
    await delay(
      Math.max(2 ** n, Number(res?.headers.get("retry-after")) || 0) * 1000,
    );
  }
  throw Error("Retry limit: " + new URL(url).hostname);
}
async function pages(table, fields, order) {
  let rows = [];
  for (let offset = 0; ; offset += 500) {
    const page = await json(
      db +
        endpoint +
        table +
        "?select=" +
        fields +
        "&order=" +
        order +
        "&limit=500&offset=" +
        offset,
      { headers },
    );
    rows.push(...page);
    if (page.length < 500) return rows;
  }
}
function tmdb(path, allowMissing = false) {
  return json(
    "https://api.themoviedb.org/3/" +
      path +
      "?language=ko-KR&api_key=" +
      encodeURIComponent(env.TMDB_API_KEY),
    {},
    allowMissing,
  );
}
const key = (type, id) => type + ":" + id;
function evidence(v) {
  const title = v.title?.normalize("NFKC") ?? "";
  if (!["confirmed", "pending"].includes(v.status) || !/^[\w-]{11}$/.test(v.id))
    return false;
  if (
    /예고편|트레일러|티저|클립|명장면|뮤직비디오|(?:슈트|수트|코스튬|무기|이스터에그|배우|캐릭터)\s*총정리|프리뷰|루머|유출|예측|촬영\s*중단|개봉\s*전|시즌\s*\d+\s*예상|preview|trailer|teaser|\bclip\b|#shorts/i.test(
      title,
    )
  )
    return false;
  return (
    (v.status === "confirmed" && v.includes_ending === true) ||
    /요약|줄거리|리뷰|총정리|몰아보기|결말|풀스토리|\brecap\b|\breview\b/i.test(
      title,
    )
  );
}
const checked = new Map();
async function playable(ids) {
  const missing = [...new Set(ids)].filter((id) => !checked.has(id));
  if (!env.YOUTUBE_API_KEY) {
    for (let i = 0; i < missing.length; i += 6)
      await Promise.all(
        missing.slice(i, i + 6).map(async (id) => {
          const res = await fetch(
            "https://www.youtube.com/oembed?format=json&url=https://www.youtube.com/watch?v=" +
              id,
            { signal: AbortSignal.timeout(20000) },
          );
          if (![200, 401, 403, 404, 410].includes(res.status))
            throw Error("YouTube oEmbed: " + res.status);
          checked.set(
            id,
            res.ok && (await res.json()).provider_name === "YouTube",
          );
        }),
      );
    return;
  }
  for (let i = 0; i < missing.length; i += 50) {
    const batch = missing.slice(i, i + 50);
    const data = await json(
      "https://www.googleapis.com/youtube/v3/videos?part=status,contentDetails&id=" +
        batch.join(",") +
        "&key=" +
        encodeURIComponent(env.YOUTUBE_API_KEY),
    );
    if (!Array.isArray(data.items)) throw Error("Invalid YouTube response");
    const good = new Set(
      data.items
        .filter((v) => {
          const r = v.contentDetails?.regionRestriction;
          return (
            v.status?.embeddable &&
            ["public", "unlisted"].includes(v.status.privacyStatus) &&
            v.status.uploadStatus === "processed" &&
            v.contentDetails?.contentRating?.ytRating !== "ytAgeRestricted" &&
            !r?.blocked?.includes("KR") &&
            (!r?.allowed || r.allowed.includes("KR"))
          );
        })
        .map((v) => v.id),
    );
    batch.forEach((id) => checked.set(id, good.has(id)));
  }
}
async function run() {
  for (const name of ["SUPABASE_URL", "SUPABASE_SERVICE_KEY", "TMDB_API_KEY"]) {
    if (!env[name]) throw Error("Missing " + name);
  }
  if (publish) {
    const [current] = await json(
      db +
        endpoint +
        "weekly_rankings?select=lists,unavailable&week_start=eq." +
        edition,
      { headers },
    );
    if (current) {
      const ids = Object.values(current.lists)
        .flat()
        .flatMap((r) => r.videos);
      await playable(ids);
      const unavailable = [...checked]
        .filter(([, ok]) => !ok)
        .map(([id]) => id)
        .sort();
      if (unavailable.length > checked.size / 2)
        throw Error("Unusually high unavailability; retaining prior health");
      if (JSON.stringify(unavailable) !== JSON.stringify(current.unavailable)) {
        await json(db + endpoint + "weekly_rankings?week_start=eq." + edition, {
          method: "PATCH",
          headers: {
            ...headers,
            "Content-Type": "application/json",
            Prefer: "return=representation",
          },
          body: JSON.stringify({ unavailable }),
        });
      }
      console.log(
        "Verified published week",
        edition,
        "videos",
        checked.size,
        "unavailable",
        unavailable.length,
      );
      return;
    }
  }
  const [contents, videos] = await Promise.all([
    pages(
      "catalog_contents",
      "id,content_type,title,status",
      "content_type,id",
    ),
    pages(
      "catalog_videos",
      "id,content_id,content_type,title,status,is_primary,includes_ending,uploaded_at",
      "id",
    ),
  ]);
  const groups = new Map();
  for (const v of videos.filter(evidence)) {
    const k = key(v.content_type, v.content_id);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(v);
  }
  const works = contents.filter(
    (c) =>
      ["confirmed", "pending"].includes(c.status) &&
      ["movie", "tv"].includes(c.content_type) &&
      groups.has(key(c.content_type, c.id)),
  );
  const trends = new Map();
  for (const type of ["movie", "tv"]) {
    const { results } = await tmdb("trending/" + type + "/week");
    if (
      !Array.isArray(results) ||
      results.length !== 20 ||
      new Set(results.map((x) => x.id)).size !== 20
    )
      throw Error("Incomplete trending list " + type);
    results.forEach((x, i) => trends.set(key(type, x.id), 100 - i * 5));
  }
  const scored = [];
  // Bound request rate even when HTTP responses complete immediately.
  for (let i = 0; i < works.length; i += 8) {
    await Promise.all([
      delay(300),
      ...works.slice(i, i + 8).map(async (c) => {
        const d = await tmdb(c.content_type + "/" + c.id, true);
        if (!d) return;
        if (
          d.id !== c.id ||
          ![d.popularity, d.vote_count, d.vote_average].every(Number.isFinite)
        )
          throw Error("Invalid TMDB details");
        const release = d.release_date || d.first_air_date;
        if (!release) return;
        const k = key(c.content_type, c.id);
        // Catalog mappings can point to the wrong sequel or an unrelated work.
        // Pending mappings need an identifiable work title before promotion.
        const compact = (text) =>
          (text ?? "")
            .normalize("NFKC")
            .toLowerCase()
            .replace(/[^\p{L}\p{N}]/gu, "");
        const names = [
          c.title,
          d.title,
          d.name,
          d.original_title,
          d.original_name,
        ]
          .map(compact)
          .filter((x) => x.length >= 2);
        const releasedVideos = groups
          .get(k)
          .filter(
            (v) =>
              (v.status === "confirmed" ||
                names.some((name) => compact(v.title).includes(name))) &&
              v.uploaded_at &&
              v.uploaded_at.slice(0, 10) >= release &&
              v.uploaded_at.slice(0, 10) <=
                new Date().toISOString().slice(0, 10),
          );
        if (!releasedVideos.length) return;
        groups.set(k, releasedVideos);
        scored.push({
          ...c,
          pop: d.popularity,
          votes: d.vote_count,
          rating: d.vote_average,
          t: trends.get(key(c.content_type, c.id)) ?? 0,
        });
      }),
    ]);
  }
  for (const type of ["movie", "tv"]) {
    const group = scored
      .filter((c) => c.content_type === type)
      .sort((a, b) => a.pop - b.pop);
    const rated = group.filter((c) => c.votes > 0);
    if (!rated.length) throw Error("Missing ratings " + type);
    const mean = rated.reduce((sum, c) => sum + c.rating, 0) / rated.length;
    let first = 0;
    group.forEach((c, i) => {
      if (i && c.pop !== group[i - 1].pop) first = i;
      c.p = (100 * first) / Math.max(1, group.length - 1);
      c.q = (10 * (c.votes * c.rating + 100 * mean)) / (c.votes + 100);
    });
  }
  const lists = {};
  for (const surface of ["home", "search"]) {
    const home = surface === "home";
    const ordered = scored
      .map((c) => ({
        ...c,
        score: home
          ? 0.5 * c.p + 0.35 * c.q + 0.15 * c.t
          : 0.3 * c.p + 0.2 * c.q + 0.5 * c.t,
      }))
      .sort(
        (a, b) =>
          b.score - a.score ||
          b.q - a.q ||
          b.votes - a.votes ||
          a.content_type.localeCompare(b.content_type) ||
          a.id - b.id,
      );
    const rows = [];
    for (
      let i = 0;
      i < ordered.length && rows.filter((x) => x.primary).length < 60;
      i += 40
    ) {
      const block = ordered.slice(i, i + 40);
      const choices = block.map((c) =>
        groups
          .get(key(c.content_type, c.id))
          .filter((v) => !home || v.includes_ending === true)
          .sort(
            (a, b) =>
              Number(b.is_primary) - Number(a.is_primary) ||
              a.id.localeCompare(b.id),
          ),
      );
      await playable(choices.flat().map((v) => v.id));
      block.forEach((c, j) => {
        const vs = choices[j].filter((v) => checked.get(v.id));
        if (vs.length)
          rows.push({
            id: c.id,
            type: c.content_type,
            videos: vs.map((v) => v.id),
            primary: vs.some((v) => v.is_primary),
            p: c.p,
            q: c.q,
            t: c.t,
            score: c.score,
          });
      });
    }
    if (
      rows.filter((r) => r.primary).length <
        Math.min(
          home ? 10 : 15,
          ordered.filter((c) =>
            groups
              .get(key(c.content_type, c.id))
              .some((v) => v.is_primary && (!home || v.includes_ending)),
          ).length,
        ) ||
      !rows.some((r) => r.primary)
    )
      throw Error("No eligible " + surface + " candidates");
    lists[surface] = rows;
  }
  const snapshot = { week_start: edition, policy_version: 1, lists };
  if (week() !== edition) throw Error("Week changed during build");
  if (env.RANKING_PREVIEW_PATH)
    await writeFile(env.RANKING_PREVIEW_PATH, JSON.stringify(snapshot));
  for (const [name, rows] of Object.entries(lists))
    console.log(
      name,
      rows.length,
      rows
        .filter((r) => r.primary)
        .slice(0, name === "home" ? 10 : 15)
        .map(
          (r) =>
            works.find((c) => c.id === r.id && c.content_type === r.type)
              ?.title,
        ),
    );
  console.log(
    "Scored",
    scored.length,
    "of",
    works.length,
    "eligible works; YouTube checks",
    checked.size,
  );
  if (publish)
    await json(db + endpoint + "weekly_rankings?on_conflict=week_start", {
      method: "POST",
      headers: {
        ...headers,
        "Content-Type": "application/json",
        Prefer: "resolution=ignore-duplicates,return=representation",
      },
      body: JSON.stringify(snapshot),
    });
}
run().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
