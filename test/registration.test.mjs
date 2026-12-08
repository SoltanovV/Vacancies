import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
process.env.DATA_DIR=mkdtempSync(join(tmpdir(),"otklik-registration-"));
const {db}=await import("../server/storage.mjs");
const {createAccount,verify}=await import("../server/auth.mjs");
const {confirmRegistration,requestRegistrationCode}=await import("../server/registration.mjs");
const password="fixture-registration-pass";

test("email code is required, expires, is single-use, and creates a regular account",async()=>{
  const now=Date.now();
  let code;
  const deliver=(email,value)=>{assert.equal(email,"first@example.com");code=value};
  const {id,email}=await requestRegistrationCode({email:" First@Example.COM ",ip:"first"},deliver,now);
  assert.equal(email,"first@example.com");
  assert.match(code,/^\d{6}$/);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM accounts").get().count,0);
  assert.equal(Buffer.from(db.prepare("SELECT digest FROM registration_challenges WHERE id=?").get(id).digest).length,32);
  await assert.rejects(requestRegistrationCode({id,ip:"first"},deliver,now+1000),{status:429});
  assert.throws(()=>confirmRegistration(id,code,password,now+600000),/истёк/);
  const old=code;
  await requestRegistrationCode({id,ip:"first"},deliver,now+600001);
  const wrong=code===old?(code==="999999"?"000000":"999999"):old;
  assert.throws(()=>confirmRegistration(id,wrong,password,now+600002),/неверный/);
  const owner=confirmRegistration(id,code,password,now+600002);
  const record=await verify("first@example.com",password,"test-ip");
  assert.equal(record.id,owner);
  assert.equal(record.mail_owner,0);
  assert.ok(record.email_verified_at);
  assert.throws(()=>confirmRegistration(id,code,password,now+600002),/неверный/);
});

test("registered and legacy accounts cannot be replaced by a registration code",async()=>{
  const owner=createAccount("existing@example.com",password);
  const result=await requestRegistrationCode({email:"existing@example.com",ip:"legacy"},()=>assert.fail("Unexpected email"));
  assert.throws(()=>confirmRegistration(result.id,"000000","another-fixture-password"),/неверный/);
  assert.equal((await verify("existing@example.com",password,"legacy")).id,owner);
});

test("failed delivery leaves no usable code",async()=>{
  let code;
  await assert.rejects(requestRegistrationCode({email:"failure@example.com",ip:"failure"},(_,value)=>{code=value;throw Error("SMTP failure")}),{status:503});
  const {id}=db.prepare("SELECT id FROM registration_challenges WHERE email=?").get("failure@example.com");
  assert.throws(()=>confirmRegistration(id,code,password),/истёк/);
});

