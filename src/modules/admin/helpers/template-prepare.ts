/**
 * Distributions don't ship the QEMU guest agent in their cloud images, so a
 * new template boots once before it is converted. cloud-init reads this from a
 * seed disk, installs the agent, resets what made that boot unique and powers
 * off. A VM that turned itself off is therefore done; one that couldn't
 * install the agent stays on, with the reason on its console.
 */

/** Volume label cloud-init looks for (its NoCloud data source). */
export const SEED_LABEL = "cidata"

/**
 * Waits for cloud-init to finish first: it keeps writing to the directories
 * cleaned here until then.
 */
const PREPARE_SCRIPT = `#!/bin/sh
# Prepares a HHN Cloud template: installs the QEMU guest agent, then resets
# the image so every instance cloned from it starts fresh.

say() { echo "hhn-cloud: $*"; }

has_agent() {
  command -v qemu-ga >/dev/null 2>&1 || [ -x /usr/sbin/qemu-ga ] || [ -x /usr/bin/qemu-ga ]
}

install_agent() {
  if command -v apt-get >/dev/null 2>&1; then
    export DEBIAN_FRONTEND=noninteractive
    apt-get -o DPkg::Lock::Timeout=120 update &&
      apt-get -o DPkg::Lock::Timeout=120 install -y qemu-guest-agent
  elif command -v dnf >/dev/null 2>&1; then
    dnf install -y qemu-guest-agent
  elif command -v yum >/dev/null 2>&1; then
    yum install -y qemu-guest-agent
  elif command -v zypper >/dev/null 2>&1; then
    zypper --non-interactive install qemu-guest-agent
  elif command -v pacman >/dev/null 2>&1; then
    pacman -Sy --needed --noconfirm qemu-guest-agent
  elif command -v apk >/dev/null 2>&1; then
    apk add qemu-guest-agent
  else
    say "no known package manager"
    return 1
  fi
}

cloud-init status --wait >/dev/null 2>&1

tries=0
until has_agent; do
  tries=$((tries + 1))
  if [ "$tries" -gt 5 ]; then
    say "FAILED to install the guest agent"
    exit 1
  fi
  say "installing the guest agent (attempt $tries of 5)"
  install_agent
  has_agent || sleep 10
done

if command -v systemctl >/dev/null 2>&1; then
  # Debian and Ubuntu start it through udev and have nothing to enable.
  systemctl enable qemu-guest-agent 2>/dev/null
elif command -v rc-update >/dev/null 2>&1; then
  rc-update add qemu-guest-agent default
fi

say "resetting the image"
if command -v apt-get >/dev/null 2>&1; then
  apt-get clean
  rm -rf /var/lib/apt/lists/*
elif command -v dnf >/dev/null 2>&1; then
  dnf clean all
fi
cloud-init clean --logs
rm -f /etc/ssh/ssh_host_*
rm -f /etc/netplan/50-cloud-init.yaml /etc/network/interfaces.d/50-cloud-init
rm -f /etc/NetworkManager/system-connections/cloud-init-*
rm -f /etc/udev/rules.d/*persistent-net*
rm -rf /var/log/journal/*
[ -f /etc/machine-id ] && : > /etc/machine-id
[ -f /var/lib/dbus/machine-id ] && [ ! -L /var/lib/dbus/machine-id ] && rm -f /var/lib/dbus/machine-id

say "the template is ready"
sync
poweroff
`

const SCRIPT_PATH = "/run/hhn-cloud-prepare.sh"

/** The files cloud-init expects on the seed disk. */
export function prepareSeedFiles(instanceId: string) {
  const script = PREPARE_SCRIPT.trimEnd()
    .split("\n")
    .map((line) => (line ? `      ${line}` : ""))
    .join("\n")

  return {
    "meta-data": `instance-id: ${instanceId}\n`,
    // No users: nobody can sign in to the VM while it is being prepared, and
    // the template holds no account besides the ones the image came with.
    "user-data": `#cloud-config
users: []
write_files:
  - path: ${SCRIPT_PATH}
    content: |
${script}
runcmd:
  - [sh, -c, "setsid sh ${SCRIPT_PATH} </dev/null >/dev/console 2>&1 &"]
`,
  }
}
