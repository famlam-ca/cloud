import { describe, expect, it } from "vite-plus/test"

import {
  PLATFORM_SETTING_GROUPS,
  PLATFORM_SETTING_KEYS,
  isPlatformSettingKey,
  parsePlatformSetting,
  platformSettingRegistry,
} from "../schemas/platform-setting"

describe("platform setting registry", () => {
  it("has a valid default for every setting", () => {
    for (const key of PLATFORM_SETTING_KEYS) {
      const config = platformSettingRegistry[key]
      expect(config.schema.safeParse(config.default).success, key).toBe(true)
    }
  })

  it("puts every setting in a known group", () => {
    for (const key of PLATFORM_SETTING_KEYS) {
      expect(
        platformSettingRegistry[key].group in PLATFORM_SETTING_GROUPS,
      ).toBe(true)
    }
  })

  it("keeps number inputs inside what the schema accepts", () => {
    for (const key of PLATFORM_SETTING_KEYS) {
      const { input, schema } = platformSettingRegistry[key]
      if (input.kind !== "number") continue
      expect(schema.safeParse(input.min).success, `${key} min`).toBe(true)
      expect(schema.safeParse(input.max).success, `${key} max`).toBe(true)
      expect(schema.safeParse(input.min - 1).success, `${key} below min`).toBe(
        false,
      )
      expect(schema.safeParse(input.max + 1).success, `${key} above max`).toBe(
        false,
      )
    }
  })

  it("recognises its own keys only", () => {
    expect(isPlatformSettingKey("instances.creationEnabled")).toBe(true)
    expect(isPlatformSettingKey("instances.nope")).toBe(false)
  })
})

describe("parsePlatformSetting", () => {
  it("returns a stored value that still validates", () => {
    expect(parsePlatformSetting("activity.retentionDays", 30, 90)).toBe(30)
    expect(parsePlatformSetting("instances.creationEnabled", false, true)).toBe(
      false,
    )
  })

  it("falls back when the stored value no longer validates", () => {
    expect(parsePlatformSetting("activity.retentionDays", 2, 90)).toBe(90)
    expect(parsePlatformSetting("activity.retentionDays", "30", 90)).toBe(90)
    expect(parsePlatformSetting("instances.creationEnabled", null, true)).toBe(
      true,
    )
  })
})
