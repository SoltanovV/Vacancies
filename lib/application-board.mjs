export const applicationStages = Object.freeze({
  applied: "Откликнулся",
  invited: "Позвали на собес",
  interviewed: "Собес пройден",
  rejected: "Отказ после собеса",
  no_reply: "Без ответа",
});

export function isApplicationStage(value) {
  return typeof value === "string" && Object.hasOwn(applicationStages, value);
}

export const applicationRecordId = jobId => "manual-application:" + jobId;

export function findApplication(entries, job) {
  return entries.find(entry => entry.job.id === job.id || job.memberIds?.includes(entry.job.id));
}

export function applicationSnapshot(job) {
  return {id:job.id, title:job.title, company:job.company, url:job.url};
}
