import {test} from 'node:test'
import assert from 'node:assert/strict'
import {requestInfo} from '../lib/request-info.js'

const direct = '直接或未提供'
const info = headers => requestInfo({headers})

test('missing or malformed headers do not create extra dimensions', () => {
  const empty = {source:direct, os:'未知', device:'未知', language:'未知'}
  assert.deepEqual(requestInfo({}), empty)
  assert.deepEqual(info({'user-agent':['Windows'], 'accept-language':['en'], referer:['https://google.com/']}), empty)
  assert.deepEqual(requestInfo({headers:{}, query:{utm_source:'private'}, url:'/?utm_source=private'}), empty)
})

test('same-site referrals accept www, local development and preview hosts', () => {
  for (const [host, referer] of [
    ['thinkchat.site','https://www.thinkchat.site/demo?query=hidden'],
    ['www.thinkchat.site','https://thinkchat.site/'],
    ['127.0.0.1:4173','http://127.0.0.1:4173/privacy'],
    ['preview.vercel.app','https://PREVIEW.vercel.app/']
  ]) assert.equal(info({host,referer}).source, '站内跳转')
})

test('external referrals drop subdomains, ports, paths, queries, fragments and user details', () => {
  const headers = {
    host:'thinkchat.site',
    referer:'https://account42.search.Example.COM.:8443/private?utm_source=secret#token',
    'user-agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0',
    'accept-language':'zh-Hans-CN,zh;q=0.9,en;q=0.8'
  }
  assert.deepEqual(info(headers), {source:'example.com', os:'Windows', device:'电脑', language:'中文'})
  for (const [referer, source] of [
    ['https://mp.weixin.qq.com/s/foo','qq.com'],
    ['https://mail.163.com/','163.com'],
    ['https://search.example.com.cn/','example.com.cn'],
    ['https://www.google.co.uk/search?q=test','google.co.uk'],
    ['https://thinkchat.site.example.org/','example.org'],
    ['https://alice.github.io/','github.io']
  ]) assert.equal(info({...headers,referer}).source, source)
})

test('unusable and private referral values are never returned', () => {
  for (const referer of [
    'file:///private', 'javascript:alert(1)', '/demo', 'not a URL', 'https://a..b.com',
    'https://alice:password@private.example.org/', 'http://intranet/', 'http://127.1',
    'http://192.168.0.1:8080', 'http://[2001:db8::1]', 'https://8.8.8.8/', 'https://co.uk',
    'https://printer.local', 'http://staff.corp.internal', 'http://dev.test', 'https://private.invalid',
    'https://13800138000.com/', 'https://138-1234-5678.cn/', 'https://192-0-2-1.net/',
    'https://123e4567-e89b-12d3-a456-426614174000.org/',
    'https://_alice.example.com', 'https://alice@example.com'
  ]) assert.equal(info({referer}).source, direct, referer)
})

test('device and platform use coarse names even for overlapping user agent tokens', () => {
  for (const [ua, os, device] of [
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148', 'iOS', '手机'],
    ['Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) Mobile', 'iOS', '平板'],
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) Mobile/15E148', 'iOS', '平板'],
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'macOS', '电脑'],
    ['Mozilla/5.0 (Linux; Android 13) Chrome/120.0 Mobile Safari/537.36', 'Android', '手机'],
    ['Mozilla/5.0 (Linux; Android 12) Chrome/119.0 Safari/537.36', 'Android', '平板'],
    ['Mozilla/5.0 (X11; CrOS x86_64 14541.0.0)', 'ChromeOS', '电脑'],
    ['Mozilla/5.0 (X11; Linux x86_64)', 'Linux', '电脑'],
    ['Mozilla/5.0 (Windows Phone 10.0; Android 6.0.1) Mobile', 'Windows', '手机'],
    ['curl/8.0', '未知', '未知']
  ]) {
    const report = info({'user-agent':ua})
    assert.deepEqual([report.os, report.device], [os, device], ua)
  }
})

test('preferred language respects quality and order without retaining locale or alternatives', () => {
  for (const [value, language] of [
    ['en-US,en;q=0.8', '英语'], ['fr;q=0.5, ja-JP;q=0.9, en;q=0.9', '日语'],
    ['en;q=0, zh-Hant-TW;q=0.5', '中文'], ['de;q=0', '未知'],
    ['*', '未知'], ['zz-XX', '未知'], ['<script>', '未知'], ['en;q=2', '未知']
  ]) assert.equal(info({'accept-language':value}).language, language, value)
})
