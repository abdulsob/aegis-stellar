import test from 'node:test'; import assert from 'node:assert/strict';
import { validateHttpsUrl, discordPayload, slackPayload, telegramPayload, emailPayload, rssFeed,
  subscribeDelivery, unsubscribeDelivery, testDelivery, deliverToSubscriptions, resetDeliveryForTests } from '../lib/delivery.ts';
const flag={id:'f1',target:'Orbit',at:new Date().toISOString(),severity:'critical',title:'Standing critical',
  whatChanged:'x',evidence:'ev',invalidation:'inv'};
test('SSRF protection',()=>{
  assert.throws(()=>validateHttpsUrl('http://example.com'));
  assert.throws(()=>validateHttpsUrl('https://127.0.0.1/hook'));
  assert.throws(()=>validateHttpsUrl('https://169.254.169.254/latest'));
  assert.throws(()=>validateHttpsUrl('https://localhost/hook'));
  assert.equal(validateHttpsUrl('https://hooks.example.com/x').host,'hooks.example.com');
});
test('channel payloads labelled unit specimens, not live-sent',()=>{
  assert.match(discordPayload(flag).content,/Vigil flag/);
  assert.match(slackPayload(flag).text,/Vigil flag/);
  assert.equal(telegramPayload('123456',flag).chat_id,'123456');
  assert.match(emailPayload('a@b.com',flag).subject,/Vigil flag/);
  assert.match(rssFeed([flag]),/<rss/); assert.match(rssFeed([flag]),/Orbit/);
});
test('subscribe, test webhook specimen, unsubscribe',async()=>{
  resetDeliveryForTests();
  const s=await subscribeDelivery({channel:'webhook',target:'https://hooks.example.com/vigil',pool:'Orbit',minSeverity:'high'});
  assert.ok(s.unsubscribeToken);
  let sent=null;
  const fake=async(url,init)=>{sent={url,body:JSON.parse(init.body)};return{ok:true,status:200};};
  const t=await testDelivery(s.subscribed.id,s.unsubscribeToken,fake);
  assert.equal(t.test.ok,true); assert.match(sent.body.flag.title,/TEST/);
  const attempts=await deliverToSubscriptions([flag],fake);
  assert.equal(attempts[0].ok,true);
  await unsubscribeDelivery(s.subscribed.id,s.unsubscribeToken);
  assert.equal((await deliverToSubscriptions([flag],fake)).length,0);
});
test('discord/slack host validation, telegram token honesty',async()=>{
  resetDeliveryForTests();
  await assert.rejects(()=>subscribeDelivery({channel:'discord',target:'https://example.com/api/webhooks/1'}));
  await assert.rejects(()=>subscribeDelivery({channel:'slack',target:'https://example.com/hook'}));
  const saved=process.env.TELEGRAM_BOT_TOKEN; delete process.env.TELEGRAM_BOT_TOKEN;
  await assert.rejects(()=>subscribeDelivery({channel:'telegram',target:'123456'}),/TELEGRAM_BOT_TOKEN/);
  if(saved)process.env.TELEGRAM_BOT_TOKEN=saved;
});
