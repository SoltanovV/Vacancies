// Aliases collapse to one requirement: repeated mentions never increase the score.
const vocabulary = {
  "C#": "c#|с#|c sharp|csharp", ".NET": "\\.net(?:\\s*(?:core|framework))?|dotnet|asp\\.?net",
  "ASP.NET": "asp\\.?net(?:\\s+core)?", "Entity Framework": "entity framework(?: core)?|ef\\s*(?:core|6)",
  SQL: "sql|t-sql|tsql", PostgreSQL: "postgres(?:ql)?|постгрес", "SQL Server":"(?:ms\\s*)?sql server|ms\\s?sql",
  MySQL:"mysql", Oracle:"oracle", MongoDB:"mongo(?:db)?", Redis:"redis", ClickHouse:"clickhouse",
  Docker:"docker|докер", Kubernetes:"kubernetes|k8s|кубернетес", Kafka:"kafka|кафк[аи]", RabbitMQ:"rabbit\\s?mq",
  REST:"rest(?:ful)?", gRPC:"grpc", GraphQL:"graphql", Git:"git", "CI/CD":"ci\\s*[/&-]\\s*cd",
  Linux:"linux|линукс", WPF:"wpf", WinForms:"winforms|windows forms", Avalonia:"avalonia", Unity:"unity",
  Blazor:"blazor", Dapper:"dapper", LINQ:"linq", "C++":"c\\+\\+", Python:"python", Java:"java", Go:"golang|go(?=\\s+(?:developer|language|разработ))",
  JavaScript:"javascript|java script|js", TypeScript:"typescript|ts", React:"react(?:js)?", Angular:"angular", Vue:"vue(?:\\.js)?",
  Azure:"azure", AWS:"aws", Elasticsearch:"elastic\\s?search", Prometheus:"prometheus", Grafana:"grafana",
  "Микросервисы":"microservices?|микросервис[\\p{L}]*", "Модульные тесты":"unit[ -]?tests?|unit[ -]?testing|юнит[ -]?тест[\\p{L}]*|модульн[\\p{L}]*\\s+тест[\\p{L}]*",
  xUnit:"xunit", NUnit:"nunit", "ООП":"ооп|oop", SOLID:"solid"
};
const patterns = Object.entries(vocabulary).map(([skill, pattern]) =>
  [skill, new RegExp("(?<![\\p{L}\\p{N}_])(?:" + pattern + ")(?![\\p{L}\\p{N}_])", "iu")]);
const mentionPatterns=patterns.map(([label,pattern])=>[label,new RegExp(pattern.source,"giu")]);

const cleanSkillText=text=>text.normalize("NFKC").replace(/[\u00ad\u200b]/g, "").replace(/[\r\n]+/g," ");

export function extractSkills(text) {
  const clean=cleanSkillText(text);
  return patterns.filter(([,pattern]) => pattern.test(clean)).map(([skill]) => skill);
}

export function extractSkillMentions(text){
  const clean=cleanSkillText(text);
  return mentionPatterns.flatMap(([label,pattern])=>
    [...new Set(clean.match(pattern)??[])].map(mention=>({label,mention})));
}

export function matchJob(job, resumeSkills) {
  const skills = extractSkills([job.title, ...(job.tags || []), job.description].join(" "));
  const matched = skills.filter(skill => resumeSkills.includes(skill));
  const missing = skills.filter(skill => !resumeSkills.includes(skill));
  return {percent: skills.length && resumeSkills.length ? Math.round(100 * matched.length / skills.length) : null, matched, missing};
}

export function compareJobs(a,b,scores,viewed) {
  const score = id => scores.get(id)?.percent ?? -1;
  return score(b.id)-score(a.id) || Number(viewed.has(a.id))-Number(viewed.has(b.id)) ||
    b.foundAt.localeCompare(a.foundAt) || a.id.localeCompare(b.id);
}
