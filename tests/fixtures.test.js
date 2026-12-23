import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { classifySignInResponse, classifyWeeklyTaskView, probeSignInHtml } from '../lib/parser.js';

const FIXTURES_DIR = resolve(import.meta.dirname, 'fixtures');
const fixtureFiles = existsSync(FIXTURES_DIR)
  ? readdirSync(FIXTURES_DIR).filter((name) => /\.(html|json|xml|txt)$/i.test(name))
  : [];

function readFixture(prefix) {
  const name = fixtureFiles.find((file) => file.startsWith(prefix));
  if (!name) return null;
  return readFileSync(resolve(FIXTURES_DIR, name), 'utf8');
}

test(
  'sanitized real-site fixtures match parser expectations',
  { skip: fixtureFiles.length === 0 ? 'no real-site fixtures provided yet (F22)' : false },
  () => {
    const forumUnsigned = readFixture('forum_unsigned.');
    if (forumUnsigned !== null) {
      assert.equal(probeSignInHtml(forumUnsigned), 'not_signed', 'forum_unsigned');
    }
    const forumSigned = readFixture('forum_signed.');
    if (forumSigned !== null) {
      assert.equal(probeSignInHtml(forumSigned), 'signed', 'forum_signed');
    }
    const forumLogin = readFixture('forum_login.');
    if (forumLogin !== null) {
      assert.equal(probeSignInHtml(forumLogin), 'unknown', 'forum_login');
    }
    const pluginSuccess = readFixture('plugin_success.');
    if (pluginSuccess !== null) {
      assert.equal(classifySignInResponse(pluginSuccess).status, 'success', 'plugin_success');
    }
    const pluginAlready = readFixture('plugin_already.');
    if (pluginAlready !== null) {
      assert.equal(classifySignInResponse(pluginAlready).status, 'signed', 'plugin_already');
    }
    const pluginError = readFixture('plugin_error.');
    if (pluginError !== null) {
      assert.equal(classifySignInResponse(pluginError).status, 'error', 'plugin_error');
    }
    const weeklyAvailable = readFixture('weekly_view_available.');
    if (weeklyAvailable !== null) {
      assert.equal(classifyWeeklyTaskView(weeklyAvailable, '7').status, 'available', 'weekly_view_available');
    }
    const weeklyClaimed = readFixture('weekly_view_claimed.');
    if (weeklyClaimed !== null) {
      assert.equal(classifyWeeklyTaskView(weeklyClaimed, '7').status, 'claimed', 'weekly_view_claimed');
    }
  }
);
