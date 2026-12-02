import assert from "node:assert/strict";
import test from "node:test";
import { chinaTransitNotice, findChinaTransit } from "../lib/china-transit.ts";

const day = (title, hotel = "") => ({ title, hotel });
const filler = (count) => Array.from({ length: count }, (_, index) => day(`第 ${index} 站`, "Scandic 或同級"));

test("Lofoten 15 days: Beijing transit with a hotel night each way", () => {
  // 線上「挪威羅弗敦群島極光15天」PDF 擷取出來的標題與住宿。
  const days = [
    day("桃園國際機場→轉機點(北京)", "北京機場中轉酒店"),
    day("轉機點(北京)-斯德哥爾摩", "ibis Styles Stockholm Odenplan 或同級"),
    ...filler(10),
    day("哥本哈根【丹麥】", "夜宿機上"),
    day("轉機點北京", "中轉酒店"),
    day("北京→桃園機場", "溫暖的家"),
  ];
  const transit = findChinaTransit(days);
  assert.deepEqual(transit, { cities: ["北京"], unnamed: false, outboundNights: 1, returnNights: 1, outbound: true, inbound: true });
  const notice = chinaTransitNotice(transit);
  assert.equal(notice.route, "去回程都經北京轉機，去程、回程各在北京住一晚。");
  assert.match(notice.document, /有效台胞證/);
});

test("a transit spent on board is not counted as a night in China", () => {
  const days = [
    day("桃園→轉機點(上海浦東)→赫爾辛基", "夜宿機上"),
    ...filler(6),
    day("赫爾辛基→上海→桃園", "溫暖的家"),
  ];
  const transit = findChinaTransit(days);
  assert.deepEqual(transit, { cities: ["上海"], unnamed: false, outboundNights: 0, returnNights: 0, outbound: true, inbound: false });
  assert.equal(chinaTransitNotice(transit).route, "去程經上海轉機。");
});

test("an unnamed transit point counts only when the plan flies a mainland airline", () => {
  // 線上芬蘭極光團（吉祥）：PDF 只寫「轉機點／過境旅館」。
  const days = [
    day("桃園國際機場→轉機點", "過境旅館"),
    day("轉機點→赫爾辛基 HELSINKI", "Scandic Ruoholahti 或同級"),
    ...filler(6),
    day("赫爾辛基→轉機點", "夜宿機上"),
    day("轉機點→桃園機場", "溫暖的家"),
  ];
  assert.equal(findChinaTransit(days), null);
  assert.equal(findChinaTransit(days, ["土耳其航空"]), null);
  // 版本混搭（有一版不是大陸航空）：分不出這份行程走哪裡，不提醒。
  assert.equal(findChinaTransit(days, ["吉祥航空｜台北出發", "長榮航空"]), null);
  const transit = findChinaTransit(days, ["吉祥航空｜台北出發"]);
  assert.deepEqual(transit, { cities: [], unnamed: true, outboundNights: 1, returnNights: 0, outbound: true, inbound: true });
  assert.equal(chinaTransitNotice(transit).route, "去回程都經中國大陸轉機，去程在轉機地住一晚。");
  assert.ok(findChinaTransit(days, ["CA"]));
  assert.equal(findChinaTransit(days, ["CAX 包機"]), null);
});

test("Ningbo is a mainland transit city", () => {
  const transit = findChinaTransit([day("桃園國際機場→寧波(轉機點)", "中轉飯店"), day("布達佩斯", "ibis"), day("布達佩斯→轉機點", "夜宿機上"), day("轉機點 → 桃園", "溫暖的家")]);
  assert.deepEqual(transit.cities, ["寧波"]);
  assert.equal(chinaTransitNotice(transit).route, "去程經寧波轉機，去程在寧波住一晚。");
});

test("several nights read naturally", () => {
  const transit = findChinaTransit([day("桃園→雪梨", "Hilton"), day("雪梨", "Hilton"), day("雪梨→上海（轉機）", "中轉住宿"), day("上海轉機", "中轉住宿")]);
  assert.equal(chinaTransitNotice(transit).route, "回程經上海轉機，回程在上海住兩晚。");
});

test("mainland cities without a transit word, Hong Kong transits and Chinese food stay quiet", () => {
  assert.equal(findChinaTransit([day("桃園→北京", "北京王府井希爾頓"), day("北京市區觀光", "北京王府井希爾頓")]), null);
  assert.equal(findChinaTransit([day("桃園→轉機點(香港)→倫敦", "夜宿機上"), day("倫敦", "Hilton")]), null);
  assert.equal(findChinaTransit([day("轉機點→斯德哥爾摩", "ibis"), day("晚餐：上海風味餐", "Scandic")]), null);
});
