import test from 'node:test'; import assert from 'node:assert/strict';
import { validateHttpsUrl, discordPayload, slackPayload, telegramPayload, emailPayload, rssFeed,
  subscribeDelivery, unsubscribeDelivery, testDelivery, deliverToSubscriptions, resetDeliveryForTests, handleTelegramUpdate } from '../lib/delivery.ts';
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
  await assert.rejects(()=>subscribeDelivery({channel:'telegram',target:'123456'}),/not switched on yet/);
  if(saved)process.env.TELEGRAM_BOT_TOKEN=saved;
});

import { deliveryEnvStatus, deliveryEncryptionKey } from '../lib/delivery.ts';
import { randomBytes } from 'node:crypto';
test('env handling: strict encryption key, status never leaks secrets',()=>{
  const saved={...process.env};
  try{
    delete process.env.TELEGRAM_BOT_TOKEN; delete process.env.RESEND_API_KEY;
    delete process.env.VIGIL_EMAIL_FROM; process.env.DELIVERY_ENCRYPTION_KEY='weak';
    assert.throws(()=>deliveryEncryptionKey(),/32 random bytes/);
    assert.match(deliveryEnvStatus().deliveryEncryption,/INVALID/);
    process.env.DELIVERY_ENCRYPTION_KEY=randomBytes(32).toString('base64');
    assert.equal(deliveryEncryptionKey().length,32);
    assert.match(deliveryEnvStatus().telegramBot,/not configured/);
    process.env.RESEND_API_KEY='re_dummy_test_only';
    assert.match(deliveryEnvStatus().email,/only email the Resend account owner/);
    process.env.VIGIL_EMAIL_FROM='Vigil <flags@notify.example.com>';
    assert.match(deliveryEnvStatus().email,/custom from/);
    assert.ok(!JSON.stringify(deliveryEnvStatus()).includes('re_dummy'));
  }finally{ for(const k of ['TELEGRAM_BOT_TOKEN','RESEND_API_KEY','VIGIL_EMAIL_FROM','DELIVERY_ENCRYPTION_KEY'])
    saved[k]===undefined?delete process.env[k]:process.env[k]=saved[k]; }
});
test('telegram/discord/slack/email payloads via fake fetch, labelled not live-sent',async()=>{
  resetDeliveryForTests();
  const saved={...process.env};
  process.env.TELEGRAM_BOT_TOKEN='123456789:'+'A'.repeat(35);
  process.env.RESEND_API_KEY='re_dummy_test_only';
  process.env.VIGIL_EMAIL_FROM='Vigil <flags@notify.example.com>';
  try{
    const sent=[];
    const fake=async(url,init)=>{sent.push({url:String(url),body:JSON.parse(init.body),
      auth:init.headers?.Authorization||null});return{ok:true,status:200};};
    const cases=[
      {channel:'telegram',target:'123456789'},
      {channel:'discord',target:'https://discord.com/api/webhooks/1/abc'},
      {channel:'slack',target:'https://hooks.slack.com/services/T/B/x'},
      {channel:'email',target:'user@example.com'}];
    for(const c of cases){
      const s=await subscribeDelivery({...c,pool:'Orbit',minSeverity:'high'});
      const t=await testDelivery(s.subscribed.id,s.unsubscribeToken,fake);
      assert.equal(t.test.ok,true,c.channel);
      assert.ok(!JSON.stringify(t).includes('re_dummy'));
    }
    assert.match(sent[0].url,/api\.telegram\.org\/bot/); assert.equal(sent[0].body.chat_id,'123456789');
    assert.ok(sent[1].body.embeds); assert.ok(sent[2].body.blocks);
    assert.match(sent[3].url,/api\.resend\.com/); assert.equal(sent[3].body.from,'Vigil <flags@notify.example.com>');
    assert.equal(sent[3].body.to,'user@example.com');
  }finally{ for(const k of ['TELEGRAM_BOT_TOKEN','RESEND_API_KEY','VIGIL_EMAIL_FROM'])
    saved[k]===undefined?delete process.env[k]:process.env[k]=saved[k]; resetDeliveryForTests(); }
});

test('telegram 401/chat-not-found explained, username rejected, /start replies chat id',async()=>{
  resetDeliveryForTests(); const saved=process.env.TELEGRAM_BOT_TOKEN;
  process.env.TELEGRAM_BOT_TOKEN='123456789:'+'A'.repeat(35);
  try{
    await assert.rejects(()=>subscribeDelivery({channel:'telegram',target:'someuser'}),/personal usernames cannot/);
    const s=await subscribeDelivery({channel:'telegram',target:'123456789'});
    const fake401=async()=>({ok:false,status:401,json:async()=>({description:'Unauthorized'})});
    const t=await testDelivery(s.subscribed.id,s.unsubscribeToken,fake401);
    assert.equal(t.test.ok,false); assert.match(t.test.note,/invalid or was revoked/);
    let sent=null; const fakeOk=async(url,init)=>{sent={url:String(url),body:JSON.parse(init.body)};return{ok:true,status:200};};
    const h=await handleTelegramUpdate({message:{chat:{id:987654321},text:'/start'}},fakeOk);
    assert.equal(h.handled,true); assert.equal(sent.body.chat_id,987654321); assert.match(sent.body.text,/987654321/);
  }finally{ saved===undefined?delete process.env.TELEGRAM_BOT_TOKEN:process.env.TELEGRAM_BOT_TOKEN=saved; resetDeliveryForTests(); }
});
