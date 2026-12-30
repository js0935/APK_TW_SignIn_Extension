import test from 'node:test';
import assert from 'node:assert/strict';
import {
  stripHtml,
  extractResponseText,
  extractFormhash,
  classifySignInResponse,
  classifySignInErrorText,
  classifyWeeklyTaskView,
  classifyWeeklyActionResult,
  extractWeeklyTaskIds,
  probeSignInHtml
} from '../lib/parser.js';

test('extractFormhash supports URL, input attribute and reversed attribute order', () => {
  assert.equal(extractFormhash('<a href="forum.php?formhash=ab12cd34">x</a>'), 'ab12cd34');
  assert.equal(extractFormhash('<input type="hidden" name="formhash" value="deadbeef" />'), 'deadbeef');
  assert.equal(extractFormhash('<input value="0a1b2c3d" name="formhash">'), '0a1b2c3d');
  assert.equal(extractFormhash('<div>no token</div>'), '');
});

test('probeSignInHtml supports custom sign-in button selectors', () => {
  const html =
    '<html><body><form><input name="formhash" value="deadbeef"></form><button id="custom-signin">簽到</button></body></html>';
  assert.equal(probeSignInHtml(html, '#custom-signin'), 'not_signed');
  assert.equal(probeSignInHtml(html, '.other'), 'signed');
  const classHtml =
    '<html><body><input name="formhash" value="deadbeef"><a class="btn signin-btn">go</a></body></html>';
  assert.equal(probeSignInHtml(classHtml, 'a.signin-btn'), 'not_signed');
});

test('extractWeeklyTaskIds finds unique Discuz task ids from links', () => {
  const html = `
    <a href="home.php?mod=task&amp;do=view&amp;id=7">task 7</a>
    <a href="home.php?mod=task&do=apply&id=12">task 12</a>
    <a href="home.php?mod=task&do=view&id=7">dup 7</a>
    <a href="home.php?mod=task&id=15&do=draw">task 15</a>
    <a href="home.php?mod=task&do=view&id=notanid">bad</a>
  `;
  assert.deepEqual(extractWeeklyTaskIds(html), ['7', '12', '15']);
  assert.deepEqual(extractWeeklyTaskIds('<div>no tasks</div>'), []);
});

test('extractResponseText unwraps JSON and CDATA and strips scripts', () => {
  assert.equal(extractResponseText('{"message":"簽到成功","code":"0"}'), '簽到成功');
  assert.equal(extractResponseText('{"ajaxreturn":{"msg":"已簽到"}}'), '已簽到');
  assert.equal(extractResponseText('<root><![CDATA[<b>簽到成功</b>]]></root>'), '簽到成功');
  assert.equal(extractResponseText('<script>var x="成功";</script><div>失敗</div>'), '失敗');
});

test('stripHtml removes tags, scripts, styles and decodes basic entities', () => {
  assert.equal(
    stripHtml('<style>.a{}</style><p>Hello&nbsp;<b>World</b> &amp; more</p>'),
    'Hello World & more'
  );
});

test('classifySignInResponse detects success, already-signed, errors and unknown', () => {
  assert.equal(classifySignInResponse('簽到成功').status, 'success');
  assert.equal(classifySignInResponse('{"message":"簽到完成"}').status, 'success');
  assert.equal(classifySignInResponse('您今天已經簽到過了').status, 'signed');
  assert.equal(classifySignInResponse('您今天已經簽到過了，請勿重複簽到').status, 'signed');
  assert.equal(classifySignInResponse('重複簽到').status, 'signed');
  assert.equal(classifySignInResponse('<root><![CDATA[已簽到]]></root>').status, 'signed');
  assert.equal(classifySignInResponse('請重新登入').status, 'error');
  assert.equal(classifySignInResponse('簽到失敗，請稍後再試').status, 'error');
  assert.equal(classifySignInResponse('未能簽到成功').status, 'error');
  assert.equal(classifySignInResponse('<script>var succ = 1;</script><div>系統忙碌</div>').status, 'error');
  assert.equal(
    classifySignInResponse('<script>var succ = 1;</script><div>今天天氣不錯</div>').status,
    'unknown'
  );
  assert.equal(classifySignInResponse('').status, 'unknown');
});

test('classifySignInResponse exposes actionable error codes', () => {
  assert.equal(classifySignInResponse('請先登入後再簽到').code, 'not_logged_in');
  assert.equal(classifySignInResponse('驗證碼錯誤，請重新輸入').code, 'captcha');
  assert.equal(classifySignInResponse('您的安全提問回答錯誤').code, 'security_question');
  assert.equal(classifySignInResponse('請勿重複簽到').code, 'rate_limited');
  assert.equal(classifySignInResponse('系統錯誤，請稍後再試').code, 'server_error');
  assert.equal(classifySignInResponse('非法請求').code, 'forbidden');
  assert.equal(classifySignInResponse('簽到成功').code, 'success');
  assert.equal(classifySignInResponse('今日已簽到').code, 'already_signed');
  assert.equal(classifySignInErrorText('今天天氣不錯').code, 'unknown');
});

test('classifyWeeklyTaskView prefers action links over boilerplate text', () => {
  const availableHtml = '<div>已完成其他任務</div><a href="home.php?mod=task&amp;do=draw&amp;id=7">領取</a>';
  assert.equal(classifyWeeklyTaskView(availableHtml, '7').status, 'available');

  const applyHtml = '<a href="home.php?mod=task&do=apply&id=7">申請</a>';
  assert.equal(classifyWeeklyTaskView(applyHtml, '7').status, 'available');

  const otherTaskHtml = '<a href="home.php?mod=task&do=draw&id=8">領取</a><div>已領取</div>';
  assert.equal(classifyWeeklyTaskView(otherTaskHtml, '7').status, 'claimed');

  const claimedHtml = '<div>任務已完成，獎勵已領取</div>';
  assert.equal(classifyWeeklyTaskView(claimedHtml, '7').status, 'claimed');

  assert.equal(classifyWeeklyTaskView('<div>已完成任務列表</div>', '7').status, 'unknown');
  assert.equal(
    classifyWeeklyTaskView(
      '<a href="home.php?mod=task&do=apply&formhash=abc">申請</a><div>已完成任務列表</div>',
      '7'
    ).status,
    'available'
  );
  assert.equal(
    classifyWeeklyTaskView('<a href="home.php?mod=task&do=draw&id=8">領取</a><div>已完成任務列表</div>', '7')
      .status,
    'unknown'
  );

  assert.equal(classifyWeeklyTaskView('<div>需要先登錄</div>', '7').status, 'login_required');
  assert.equal(classifyWeeklyTaskView('<div>已經看過這頁</div>', '7').status, 'unknown');
  assert.equal(
    classifyWeeklyTaskView('<script>var html="do=draw&id=7";</script><div>今天天氣不錯</div>', '7').status,
    'unknown'
  );
});

test('classifyWeeklyActionResult handles success, already, errors and login', () => {
  assert.equal(classifyWeeklyActionResult('領取成功，獲得 10 積分').status, 'success');
  assert.equal(classifyWeeklyActionResult('對不起，您已完成該任務，獎勵已領取').status, 'already');
  assert.equal(classifyWeeklyActionResult('對不起，您尚未申請該任務').status, 'error');
  assert.equal(classifyWeeklyActionResult('請先登入後再操作').status, 'login_required');
  assert.equal(classifyWeeklyActionResult('{"message":"恭喜您獲得獎勵"}').status, 'success');
  assert.equal(classifyWeeklyActionResult('系統忙碌中').status, 'unknown');
});

test('probeSignInHtml distinguishes button present, absent and login pages', () => {
  const withButton = '<input name="formhash" value="deadbeef"><a id="my_amupper" href="#">簽到</a>';
  assert.equal(probeSignInHtml(withButton), 'not_signed');

  const withClassButton = '<input name="formhash" value="deadbeef"><a class="amupper-btn" href="#">簽到</a>';
  assert.equal(probeSignInHtml(withClassButton), 'not_signed');

  const withoutButton = '<input name="formhash" value="deadbeef"><div>forum</div>';
  assert.equal(probeSignInHtml(withoutButton), 'signed');

  const loginPage = '<form id="loginform"><input name="formhash" value="deadbeef"></form>';
  assert.equal(probeSignInHtml(loginPage), 'unknown');

  const scriptOnly =
    '<script>document.write("<div id=\\"my_amupper\\"></div>")</script><input name="formhash" value="deadbeef">';
  assert.equal(probeSignInHtml(scriptOnly), 'signed');

  assert.equal(probeSignInHtml(''), 'unknown');

  const signedButtonText =
    '<input name="formhash" value="deadbeef"><a id="my_amupper" class="amupper">已簽到</a>';
  assert.equal(probeSignInHtml(signedButtonText), 'signed');

  const disabledButton =
    '<input name="formhash" value="deadbeef"><a id="my_amupper" class="amupper disabled">簽到</a>';
  assert.equal(probeSignInHtml(disabledButton), 'signed');

  const hiddenButton =
    '<input name="formhash" value="deadbeef"><a id="my_amupper" style="display:none">簽到</a>';
  assert.equal(probeSignInHtml(hiddenButton), 'signed');

  const signedPageWithButton =
    '<input name="formhash" value="deadbeef"><div>今日已簽到</div><a id="my_amupper">簽到</a>';
  assert.equal(probeSignInHtml(signedPageWithButton), 'signed');

  const loggedInWithLogoutLink =
    '<input name="formhash" value="deadbeef"><a href="member.php?mod=logging&action=logout&formhash=deadbeef">登出</a><div>forum</div>';
  assert.equal(probeSignInHtml(loggedInWithLogoutLink), 'signed');
  const loginActionPage =
    '<form action="member.php?mod=logging&action=login"><input name="formhash" value="deadbeef"></form>';
  assert.equal(probeSignInHtml(loginActionPage), 'unknown');
});
