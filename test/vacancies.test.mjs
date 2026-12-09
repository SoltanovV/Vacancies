import test from "node:test";
import assert from "node:assert/strict";
import {getApplicationLink,groupVacancies,postingUrl} from "../lib/vacancy-records.mjs";
import {hasClosedNotice} from "../lib/vacancy-closure.mjs";

const direct={
  id:"employer",url:"https://acme.ru/jobs/backend-17",source:"acme.ru",title:"Разработчик C#",
  company:"Acme",location:"Москва",status:"new",foundAt:"2026-12-09",availability:"open"
};
const board={
  ...direct,id:"board",url:"https://talanto.work/jobs/listing-17",source:"Talanto",foundAt:"2026-12-08"
};

test("a confirmed duplicate keeps the employer URL and prior application identity",()=>{
  const [job]=groupVacancies([direct,{...board,originUrl:direct.url+"?utm_source=board",status:"sent",email:"saved@acme.ru"}]);
  assert.equal(job.id,"board");
  assert.equal(job.verificationId,"employer");
  assert.equal(job.url,direct.url);
  assert.equal(job.status,"sent");
  assert.equal(job.email,"saved@acme.ru");
  assert.equal(job.foundAt,"2026-12-08");
  assert.deepEqual(job.alternateLinks,[{url:board.url,source:"Talanto"}]);
});

test("copies require a shared reference or unambiguous full content",()=>{
  const description="Команда расчётов переносит обработку возвратов в отдельный сервис. В задачи входят поддержка интеграций банка, аудит событий происхождения возвратов, измерение времени обработки и реализация интеграционных тестов на .NET.";
  const official={...direct,description};
  const copy={...board,description};
  assert.equal(groupVacancies([official,copy]).length,1);
  assert.equal(groupVacancies([official,{...copy,location:"Самара"}]).length,2);
  assert.equal(groupVacancies([official,{...copy,description:description+" Другая команда."}]).length,2);
  assert.equal(groupVacancies([official,copy,{...official,id:"other",url:"https://acme.ru/jobs/backend-18"}]).length,3);
  assert.equal(groupVacancies([official,{...copy,originUrl:"https://acme.ru/jobs/backend-17?office=2"}]).length,2);
  assert.equal(groupVacancies([{...direct,referenceUrl:"https://spb.hh.ru/vacancy/4242/"},{...board,url:"https://hh.ru/vacancy/4242?hhtmFrom=search"}]).length,1);
  assert.equal(postingUrl("https://acme.ru/career/jobs/"),null);
});

test("a direct closure overrides a repost and inline positions retain their identities",()=>{
  const closed={...direct,availability:"closed",checkedAt:"2026-12-09T12:00:00Z"};
  const [job]=groupVacancies([closed,{...board,originUrl:direct.url,availability:"open"}]);
  assert.equal(job.availability,"closed");
  assert.equal(groupVacancies([{...direct,pageKind:"listing"},{...direct,id:"next",pageKind:"listing",location:"Омск"}]).length,2);
});

test("only explicit closing notices qualify",()=>{
  const plain=html=>html.replace(/<[^>]+>/g," ").replace(/\s+/g," ").trim();
  assert.ok(hasClosedNotice("<title>Разработчик C# | Архив</title>",plain));
  assert.ok(hasClosedNotice("<p><strong>Вакансия находится в архиве</strong></p>",plain));
  assert.ok(hasClosedNotice("<h2>Набор по вакансии закрыт</h2>",plain));
  assert.equal(hasClosedNotice("<title>Вакансии</title><p>Если вакансия закрыта, подпишитесь.</p>",plain),false);
  assert.equal(hasClosedNotice("<script>var emptyState='<p>Вакансия закрыта</p>'</script>",plain),false);
});


test("application links prefer the employer, identify fallback publications and exclude closed jobs",()=>{
  assert.deepEqual(getApplicationLink(direct),{url:direct.url,label:"Откликнуться"});
  assert.deepEqual(getApplicationLink({...board,originUrl:direct.url+"?utm_source=board"}),{url:direct.url,label:"Откликнуться"});
  assert.deepEqual(getApplicationLink(board),{url:board.url,label:"Открыть публикацию"});
  assert.equal(getApplicationLink({...direct,availability:"closed"}),null);
  assert.equal(getApplicationLink({...direct,url:"http://acme.ru/jobs/backend-17"}),null);
});
test("a legacy queue record appears as an ordinary vacancy",()=>{
  assert.equal(groupVacancies([{...direct,status:"queued"}])[0].status,"new");
});
