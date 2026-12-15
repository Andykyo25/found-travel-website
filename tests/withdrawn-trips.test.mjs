import assert from "node:assert/strict";
import test from "node:test";
import { isWithdrawnTrip, listedTrips } from "../lib/withdrawn-trips.ts";
import { tripDestinations } from "../lib/destinations.ts";

const trip = (id, badge) => ({ id, badge, region: "", days: "", title: id, summary: "", price: "", featured: false, image: "", plans: [], departures: [] });

test("mainland China trips are withdrawn from the public site", () => {
  for (const badge of ["中國", "大陸", "中國大陸", " 中國 "]) assert.equal(isWithdrawnTrip(trip("a", badge)), true, badge);
  for (const badge of ["港澳", "日本", "東歐", ""]) assert.equal(isWithdrawnTrip(trip("a", badge)), false, badge);
});

test("listed trips leave no China destination page", () => {
  const trips = listedTrips([trip("zjj", "中國"), trip("tokyo", "日本"), trip("hk", "港澳")]);
  assert.deepEqual(trips.map((item) => item.id), ["tokyo", "hk"]);
  assert.deepEqual(tripDestinations(trips).map((destination) => destination.name).sort(), ["日本", "港澳"].sort());
});
