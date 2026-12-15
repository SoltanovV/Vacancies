import {db} from "./storage.mjs";
import {groupVacancies} from "../lib/vacancy-records.mjs";
import {visibleVacancies} from "../lib/job-match.mjs";

const visitGap = 30 * 60 * 1000;

export function visitFeed(owner, now = Date.now(), plan) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const key = owner + ":feed-visit";
    const saved = db.prepare("SELECT data FROM records WHERE id=? AND owner=?").get(key, owner);
    const previous = saved && JSON.parse(saved.data);
    const jobs = db.prepare("SELECT data FROM records WHERE owner=? AND kind='job'").all(owner).map(row => JSON.parse(row.data));
    const snapshot = jobs.map(job => job.id);
    const groups = groupVacancies(jobs);
    const cards = plan ? visibleVacancies(groups,plan) : groups;
    let baseline = previous?.baseline ?? snapshot;
    if (previous && now - previous.lastVisit >= visitGap) baseline = previous.snapshot;
    const known = new Set(baseline);
    const freshIds = cards.filter(job => job.status !== "hidden" && job.availability !== "closed" && job.memberIds.every(id=>!known.has(id))).map(job => job.id);
    const state = JSON.stringify({baseline, snapshot, lastVisit: now});
    db.prepare("INSERT INTO records(id,owner,kind,data) VALUES(?,?,'feed-visit',?) ON CONFLICT(id) DO UPDATE SET data=excluded.data WHERE records.owner=excluded.owner").run(key, owner, state);
    db.exec("COMMIT");
    return {jobs:cards, freshIds, firstVisit: !previous};
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}


export function getViewedJobs(owner) {
  return db.prepare("SELECT substr(id, ?) AS jobId FROM records WHERE owner=? AND kind='job-view'")
    .all((owner + ":view:").length + 1, owner).map(row => row.jobId);
}

export function markJobViewed(owner, id) {
  const job = db.prepare("SELECT 1 FROM records WHERE owner=? AND id=? AND kind='job'").get(owner, owner + ":" + id);
  if (!job) return false;
  db.prepare("INSERT OR IGNORE INTO records(id,owner,kind,data) VALUES(?,?,'job-view','{}')").run(owner + ":view:" + id, owner);
  return true;
}
