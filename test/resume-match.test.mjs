import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {mkdtempSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {primaryResumeKeywords} from "../lib/resume-keywords.mjs";
process.env.DATA_DIR=mkdtempSync(join(tmpdir(),"otklik-resume-"));
const {db}=await import("../server/storage.mjs");
const {resumeMatch,resumeSearchKeywords,resumeKeywordDraft}=await import("../server/resume-match.mjs");

function pdf(text) {
  const stream="BT /F1 14 Tf 50 700 Td ("+text+") Tj ET\n";
  const objects=[
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Length "+stream.length+" >>\nstream\n"+stream+"endstream"
  ];
  let output="%PDF-1.4\n";
  const offsets=["0000000000 65535 f \n"];
  for (const [index,object] of objects.entries()) {
    offsets.push(String(output.length).padStart(10,"0")+" 00000 n \n");
    output+=(index+1)+" 0 obj\n"+object+"\nendobj\n";
  }
  return Buffer.from(output+"xref\n0 "+offsets.length+"\n"+offsets.join("")+
    "trailer\n<< /Size "+offsets.length+" /Root 1 0 R >>\nstartxref\n"+output.length+"\n%%EOF\n");
}

const toolAvailable=spawnSync("pdftotext",["-v"],{windowsHide:true}).status===0;
test("ranking reads existing PDF files and recomputes when a new one is uploaded",{
  skip:!toolAvailable && process.platform==="win32"
},async()=>{
  db.prepare("INSERT INTO files VALUES (?,?)").run("legacy/resume.pdf",pdf("C# .NET PostgreSQL"));
  db.prepare("INSERT INTO files VALUES (?,?)").run("second/resume.pdf",pdf("Java Docker"));
  assert.deepEqual(await resumeMatch("alice",{resumeKey:"legacy/resume.pdf"}),{
    state:"ready",skills:["C#",".NET","PostgreSQL"]
  });
  assert.deepEqual(await resumeMatch("alice",{resumeKey:"second/resume.pdf"}),{
    state:"ready",skills:["Docker","Java"]
  });
  assert.deepEqual(await resumeSearchKeywords("alice",{resumeKey:"legacy/resume.pdf"}),{
    state:"ready",keywords:["C#",".NET"]
  });
  assert.deepEqual(await resumeSearchKeywords("alice",{resumeKey:"second/resume.pdf"}),{
    state:"ready",keywords:["Java"]
  });
  assert.deepEqual((await resumeKeywordDraft("alice",{resumeKey:"legacy/resume.pdf"})).items,[
    {text:"C#",enabled:true,group:"primary"},
    {text:".NET",enabled:true,group:"primary"},
    {text:"PostgreSQL",enabled:true,group:"secondary"}
  ]);
  assert.deepEqual(resumeMatch("bob",{}),{state:"missing",skills:[]});
});

test("initial search keywords prefer the main stack over supporting tools and old projects",()=>{
  assert.deepEqual(primaryResumeKeywords([
    "Senior C# / .NET разработчик","Ключевые навыки: C#, .NET, ASP.NET Core, Docker, SQL, Git, PostgreSQL",
    "Опыт работы","Java Developer, Spring Boot","Java Developer, Kotlin","Проект на Unity и Python"
  ].join("\n")),["C#",".NET","ASP.NET"]);
  assert.deepEqual(primaryResumeKeywords("Python Developer\nSkills: Python, FastAPI, PostgreSQL, Docker\nEducation\nProject in Java"),["Python","FastAPI"]);
  assert.deepEqual(primaryResumeKeywords("Технологии\nGit, SQL, Docker, Kubernetes, Redis"),[]);
  assert.deepEqual(primaryResumeKeywords("Навыки: Go, PostgreSQL"),["Go"]);
});
