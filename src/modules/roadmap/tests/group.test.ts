import { describe, expect, it } from "vite-plus/test"

import { groupRoadmap } from "../helpers/group"

describe("groupRoadmap", () => {
  const view = groupRoadmap([
    { stage: "shipped", title: "Done" },
    { note: "Halfway", stage: "building", title: "Doing" },
    { stage: "wishlist", title: "Dream" },
    { stage: "next", title: "Soon" },
    { stage: "building", title: "Started early" },
    { stage: "next", title: "Also soon" },
  ])

  it("splits building and shipped items, keeping list order", () => {
    expect(view.inProgress.map((item) => item.title)).toEqual([
      "Doing",
      "Started early",
    ])
    expect(view.shipped.map((item) => item.title)).toEqual(["Done"])
  })

  it("orders horizons by stage and drops empty ones", () => {
    expect(
      view.horizons.map((horizon) => [
        horizon.id,
        horizon.items.map((item) => item.title),
      ]),
    ).toEqual([
      ["next", ["Soon", "Also soon"]],
      ["wishlist", ["Dream"]],
    ])
  })

  it("counts items per section", () => {
    expect(view.counts).toEqual({
      building: 2,
      planned: 3,
      shipped: 1,
      total: 6,
    })
  })
})
