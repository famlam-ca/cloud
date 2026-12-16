import { describe, expect, it } from "vite-plus/test"

import {
  findFamily,
  resolveRelease,
  resolveReleaseFromName,
  resolveReleaseFromUrl,
  suggestTemplateName,
  templateSlug,
  versionsMatch,
} from "../helpers/release-resolver"

describe("resolveReleaseFromUrl", () => {
  it.each([
    [
      "https://cloud-images.ubuntu.com/noble/current/noble-server-cloudimg-amd64.img",
      {
        codename: "noble numbat",
        family: "ubuntu",
        isLts: true,
        version: "24.04",
      },
    ],
    [
      "https://cloud-images.ubuntu.com/resolute/current/resolute-server-cloudimg-amd64.img",
      {
        codename: "resolute raccoon",
        family: "ubuntu",
        isLts: true,
        version: "26.04",
      },
    ],
    [
      "https://cloud-images.ubuntu.com/releases/25.10/release/ubuntu-25.10-server-cloudimg-amd64.img",
      {
        codename: "questing quokka",
        family: "ubuntu",
        isLts: false,
        version: "25.10",
      },
    ],
    [
      "https://cloud.debian.org/images/cloud/trixie/latest/debian-13-genericcloud-amd64.qcow2",
      { codename: "trixie", family: "debian", isLts: false, version: "13" },
    ],
    [
      "https://cloud.debian.org/images/cloud/bookworm/latest/debian-12-generic-amd64.qcow2",
      { codename: "bookworm", family: "debian", isLts: false, version: "12" },
    ],
    [
      "https://download.fedoraproject.org/pub/fedora/linux/releases/42/Cloud/x86_64/images/Fedora-Cloud-Base-Generic-42-1.1.x86_64.qcow2",
      { codename: null, family: "fedora", isLts: false, version: "42" },
    ],
    [
      "https://dl.rockylinux.org/pub/rocky/9/images/x86_64/Rocky-9-GenericCloud-Base.latest.x86_64.qcow2",
      { codename: null, family: "rocky-linux", isLts: false, version: "9" },
    ],
    [
      "https://repo.almalinux.org/almalinux/9/cloud/x86_64/images/AlmaLinux-9-GenericCloud-latest.x86_64.qcow2",
      { codename: null, family: "almalinux", isLts: false, version: "9" },
    ],
    [
      "https://cloud.centos.org/centos/10-stream/x86_64/images/CentOS-Stream-GenericCloud-10-latest.x86_64.qcow2",
      { codename: null, family: "centos-stream", isLts: false, version: "10" },
    ],
    [
      "https://download.opensuse.org/repositories/Cloud:/Images:/Leap_15.6/images/openSUSE-Leap-15.6.x86_64-NoCloud.qcow2",
      {
        codename: null,
        family: "opensuse-leap",
        isLts: false,
        version: "15.6",
      },
    ],
    [
      "https://geo.mirror.pkgbuild.com/images/latest/Arch-Linux-x86_64-cloudimg.qcow2",
      {
        codename: null,
        family: "arch-linux",
        isLts: false,
        version: "rolling",
      },
    ],
    [
      "https://dl-cdn.alpinelinux.org/alpine/v3.21/releases/cloud/nocloud_alpine-3.21.0-x86_64-bios-cloudinit-r0.qcow2",
      { codename: null, family: "alpine-linux", isLts: false, version: "3.21" },
    ],
  ])("reads %s", (url, expected) => {
    const resolved = resolveReleaseFromUrl(url)
    expect(resolved).toMatchObject({
      codename: expected.codename,
      family: { slug: expected.family },
      isLts: expected.isLts,
      source: "url",
      version: expected.version,
    })
  })

  it("gives the family's built-in logo", () => {
    expect(
      resolveReleaseFromUrl(
        "https://dl.rockylinux.org/pub/rocky/9/images/x86_64/Rocky-9-GenericCloud-Base.latest.x86_64.qcow2",
      )?.family,
    ).toMatchObject({ icon: "logo:rocky-linux", name: "Rocky Linux" })
  })

  it("leaves the version empty for an unknown Ubuntu codename", () => {
    expect(
      resolveReleaseFromUrl(
        "https://cloud-images.ubuntu.com/zesty/current/zesty-server-cloudimg-amd64.img",
      ),
    ).toMatchObject({ family: { slug: "ubuntu" }, version: null })
  })

  it("does not take the architecture for a version", () => {
    expect(
      resolveReleaseFromUrl("https://mirror.test/debian/generic-amd64.qcow2")
        ?.version,
    ).toBeNull()
  })

  it("returns null for unknown images and non-URLs", () => {
    expect(
      resolveReleaseFromUrl("https://example.test/my-image.qcow2"),
    ).toBeNull()
    expect(resolveReleaseFromUrl("not a url")).toBeNull()
  })
})

describe("resolveReleaseFromName", () => {
  it("reads family, version and LTS from a name", () => {
    expect(resolveReleaseFromName("Ubuntu 24.04 LTS")).toMatchObject({
      codename: "noble numbat",
      family: { slug: "ubuntu" },
      isLts: true,
      source: "name",
      version: "24.04",
    })
    expect(resolveReleaseFromName("Rocky Linux 9")).toMatchObject({
      family: { slug: "rocky-linux" },
      isLts: false,
      version: "9",
    })
  })

  it("falls back to the slug and understands codenames", () => {
    expect(resolveReleaseFromName("", "debian-13")).toMatchObject({
      codename: "trixie",
      version: "13",
    })
    expect(resolveReleaseFromName("Debian Bookworm")).toMatchObject({
      version: "12",
    })
  })

  it("returns null without a known family", () => {
    expect(resolveReleaseFromName("My golden image", "golden")).toBeNull()
  })
})

describe("resolveRelease", () => {
  it("prefers the URL over the name", () => {
    expect(
      resolveRelease({
        imageUrl:
          "https://cloud-images.ubuntu.com/noble/current/noble-server-cloudimg-amd64.img",
        name: "Ubuntu 26.04",
        slug: "ubuntu-26-04",
      }),
    ).toMatchObject({ source: "url", version: "24.04" })
  })

  it("uses the name's version when the URL has none", () => {
    expect(
      resolveRelease({
        imageUrl: "https://example.test/fedora/latest/Fedora-Cloud.qcow2",
        name: "Fedora 42",
        slug: "fedora-42",
      }),
    ).toMatchObject({
      family: { slug: "fedora" },
      source: "url",
      version: "42",
    })
  })

  it("falls back to the name without a URL", () => {
    expect(
      resolveRelease({ imageUrl: null, name: "Debian 13", slug: "debian-13" }),
    ).toMatchObject({ source: "name", version: "13" })
  })
})

describe("findFamily", () => {
  const families = [
    { id: "1", name: "Ubuntu", slug: "ubuntu" },
    { id: "2", name: "Rocky", slug: "rocky" },
    { id: "3", name: "Alma Linux", slug: "alma-linux" },
  ]

  it("matches by slug, name or alias", () => {
    const resolve = (url: string) => resolveReleaseFromUrl(url)?.family
    const ubuntu = resolve(
      "https://cloud-images.ubuntu.com/noble/current/noble-server-cloudimg-amd64.img",
    )
    const rocky = resolve(
      "https://dl.rockylinux.org/pub/rocky/9/images/x86_64/Rocky-9-GenericCloud-Base.latest.x86_64.qcow2",
    )
    const alma = resolve(
      "https://repo.almalinux.org/almalinux/9/cloud/x86_64/images/AlmaLinux-9-GenericCloud-latest.x86_64.qcow2",
    )
    expect(ubuntu && findFamily(families, ubuntu)?.id).toBe("1")
    expect(rocky && findFamily(families, rocky)?.id).toBe("2")
    expect(alma && findFamily(families, alma)?.id).toBe("3")
  })

  it("returns null when no family fits", () => {
    const debian = resolveReleaseFromName("Debian 13")?.family
    expect(debian && findFamily(families, debian)).toBeNull()
  })
})

describe("versionsMatch", () => {
  it("treats a major version as matching its point releases", () => {
    expect(versionsMatch("9", "9.5")).toBe(true)
    expect(versionsMatch("24.04", "24.04")).toBe(true)
    expect(versionsMatch("24.04", "26.04")).toBe(false)
    expect(versionsMatch("1", "10")).toBe(false)
  })
})

describe("suggestTemplateName", () => {
  it("names a template after its release", () => {
    const noble = resolveReleaseFromUrl(
      "https://cloud-images.ubuntu.com/noble/current/noble-server-cloudimg-amd64.img",
    )
    const arch = resolveReleaseFromUrl(
      "https://geo.mirror.pkgbuild.com/images/latest/Arch-Linux-x86_64-cloudimg.qcow2",
    )
    const debian = resolveReleaseFromName("Debian 13")
    expect(noble && suggestTemplateName(noble)).toBe("Ubuntu 24.04 LTS")
    expect(arch && suggestTemplateName(arch)).toBe("Arch Linux")
    expect(debian && suggestTemplateName(debian)).toBe("Debian 13")
  })
})

describe("templateSlug", () => {
  it("keeps dots between characters", () => {
    expect(templateSlug("Ubuntu 24.04 LTS")).toBe("ubuntu-24.04-lts")
    expect(templateSlug("  Rocky Linux 9.5 (minimal)! ")).toBe(
      "rocky-linux-9.5-minimal",
    )
    expect(templateSlug("Débian 13")).toBe("debian-13")
    expect(templateSlug("v. 2 .. beta.")).toBe("v.2.beta")
  })

  it("always fits the template slug format", () => {
    for (const name of ["a - . - b", "...x...", "--y--", "Ünïcode 1.0"]) {
      const slug = templateSlug(name)
      expect(slug).toMatch(/^[a-z0-9]+([.-][a-z0-9]+)*$/)
    }
  })
})
