# HHN Cloud

A PVE Cloud Compute Platform | Create and manage virtual compute on demand

Learn more: [Wiki](https://wiki.famlam.ca/en/hhn-cloud)

## Stack

Built on Next.js, with tRPC, Drizzle with Postgres, BullMQ with Redis, Better Auth with Authentik login. Compute runs on Proxmox and networking is managed through OPNsense.

## Local development

Requirements:

- [Bun](https://bun.sh) and Docker (for Postgres and Redis).
- [Proxmox VE](https://www.proxmox.com/en/products/proxmox-virtual-environment/overview) 9.x and an API token, see [Proxmox](#proxmox).
- [OPNsense](https://opnsense.org) with Kea DHCP and an API key, see [OPNsense](#opnsense).

```bash
cp .env.example .env        # fill in values, see below
docker compose up -d        # Postgres on :5432, Redis on :6379
bun install
bun db:push
bun dev                     # http://localhost:3000
```

On a fresh database, sign in as a platform admin and use **Set up platform** on the admin dashboard. It adds starter OS templates, resource plans and the cloud network. Templates that are missing in Proxmox can be built from their cloud images with **Build** (in the setup result or under **Admin > Templates**), or created by hand with the commands it shows.

### Building templates from cloud images

A template with a cloud image URL can be built, and later rebuilt from a newer image, from **Admin > Templates**. Proxmox downloads the image itself, imports it as the disk of a new VM in the template VMID range, boots that once to install the QEMU guest agent and converts it into a template. A rebuild goes to a new VMID and the template is switched over once it is ready, so new instances never wait on a missing template. Requirements:

- Proxmox VE 9.x. Older 8.x releases lack some or all of the `import` content type this relies on.
- A storage with the **Import** content type enabled (usually `local`, under Datacenter > Storage) to download images to, and one that holds disk images (e.g. `local-lvm`) for the template. Pick them in the build dialog, or preselect them with `PROXMOX_IMPORT_STORAGE` and `PROXMOX_TEMPLATE_STORAGE`.
- DHCP and internet access on the cloud network's VLAN, for the build VM to download the guest agent.
- The API token needs the `HHNCloudImport` role on the import storage (see [Proxmox](#proxmox)). Downloading from a URL also needs `Sys.Audit` and `Sys.Modify` on `/`, which the `HHNCloudSystem` role grants.

The image is verified against the distribution's `SHA512SUMS`, `SHA256SUMS` or `CHECKSUM` file next to it when there is one, or against a checksum entered in the dialog.

#### Guest agent

Every built template has the [QEMU guest agent](https://pve.proxmox.com/wiki/Qemu-guest-agent) installed, so every instance has it from its first boot, also one without internet access. Proxmox uses it to shut instances down cleanly and to freeze their file systems during backups.

Cloud images mostly come without it. The build therefore uploads a small seed disk next to the image, from which cloud-init installs the agent on the VM's first boot, resets what that boot left behind (cloud-init state, machine ID, SSH host keys, logs) and powers the VM off. The build then removes the DHCP leases the VM got. A VM that hasn't turned itself off after 15 minutes fails the build and is removed. This works for distributions that use apt, dnf, yum, zypper, pacman or apk.

## Infrastructure setup

HHN Cloud reaches Proxmox and OPNsense through their APIs, each with a dedicated account that holds only the privileges the platform uses. Set both up once per environment.

### Proxmox

The platform runs on one node and keeps every VM it creates, templates included, in one resource pool. Its VM privileges are granted on that pool, so it can only touch its own VMs and never the rest of the cluster.

Run the following as `root` on any node, after setting the variables at the top to match your environment:

```sh
NODE=pve-01             # node the platform runs VMs on (PROXMOX_NODE)
POOL=hhn-cloud          # pool for the platform's VMs and templates (PROXMOX_POOL)
BRIDGE=vmbr0            # bridge the instances' network cards attach to
DISK_STORAGE=local-lvm  # disks of instances and templates (PROXMOX_TEMPLATE_STORAGE)
IMPORT_STORAGE=local    # cloud image downloads, needs the Import content type (PROXMOX_IMPORT_STORAGE)
BACKUP_STORAGE=local    # instance backups (PROXMOX_BACKUP_STORAGE)
PVE_USER=hhn-cloud@pve

# Pool
pveum pool add "$POOL" --comment "HHN Cloud instances and templates"

# Roles
pveum role add HHNCloudSystem  --privs "Sys.Audit Sys.Modify"
pveum role add HHNCloudNode    --privs "Sys.Audit"
pveum role add HHNCloudVM      --privs "VM.Allocate VM.Audit VM.Backup VM.Clone VM.Config.CDROM VM.Config.CPU VM.Config.Cloudinit VM.Config.Disk VM.Config.HWType VM.Config.Memory VM.Config.Network VM.Config.Options VM.PowerMgmt"
pveum role add HHNCloudNetwork --privs "SDN.Use"
pveum role add HHNCloudStorage --privs "Datastore.Audit Datastore.AllocateSpace"
pveum role add HHNCloudImport  --privs "Datastore.Audit Datastore.Allocate Datastore.AllocateTemplate"

# User
pveum user add "$PVE_USER" --comment "HHN Cloud platform"

# Permissions
pveum acl modify /                                 --users "$PVE_USER" --roles HHNCloudSystem --propagate 0
pveum acl modify "/nodes/$NODE"                    --users "$PVE_USER" --roles HHNCloudNode
pveum acl modify "/pool/$POOL"                     --users "$PVE_USER" --roles HHNCloudVM
pveum acl modify "/sdn/zones/localnetwork/$BRIDGE" --users "$PVE_USER" --roles HHNCloudNetwork
pveum acl modify "/storage/$DISK_STORAGE"          --users "$PVE_USER" --roles HHNCloudStorage
pveum acl modify "/storage/$BACKUP_STORAGE"        --users "$PVE_USER" --roles HHNCloudStorage
pveum acl modify "/storage/$IMPORT_STORAGE"        --users "$PVE_USER" --roles HHNCloudImport

# API token (the secret is printed once, save it now)
pveum user token add "$PVE_USER" platform --privsep 0 --comment "HHN Cloud platform"
```

What each grant is for:

| Path                               | Role              | Used for                                                                                                                                                   |
| ---------------------------------- | ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/`, not propagated                | `HHNCloudSystem`  | Security groups, which live in the cluster firewall, and downloading cloud images from a URL. Without propagation it does not reach nodes, storage or VMs. |
| `/nodes/<node>`                    | `HHNCloudNode`    | Node status and task progress.                                                                                                                             |
| `/pool/<pool>`                     | `HHNCloudVM`      | Creating, cloning, configuring, powering, backing up, firewalling and deleting instances and templates. Inherited by every VM in the pool.                 |
| `/sdn/zones/localnetwork/<bridge>` | `HHNCloudNetwork` | Attaching instances to the bridge and the cloud network VLAN.                                                                                              |
| `/storage/<disk storage>`          | `HHNCloudStorage` | Instance and template disks, including resizing them.                                                                                                      |
| `/storage/<backup storage>`        | `HHNCloudStorage` | Writing backups and pruning old ones. Pruning is done per VM, so it needs no `Datastore.Allocate`, on any storage type (directory, PBS, …).                |
| `/storage/<import storage>`        | `HHNCloudImport`  | Downloading cloud images and removing them once imported. Removing a file no VM owns takes `Datastore.Allocate`.                                           |

Good to know:

- The user has no password, so it cannot sign in to the web UI. With `--privsep 0` the token acts with the user's permissions.
- Templates must be in the pool for instances to be cloned from them. Built templates and the commands from **Set up platform** put them there. To move an existing template in, run `pveum pool modify "$POOL" --vms <vmid>`.
- `POOL` in the script and `PROXMOX_POOL` must name the same pool. New VMs are created in `PROXMOX_POOL`, and if the token has no `VM.Allocate` there, cloning fails with a bare `Permission check failed` (no path).
- The token only sees the VMs in its pool, so keep the instance and template VMID ranges (`NEXT_PUBLIC_PROXMOX_CLOUD_VM_VMID_RANGE`, `NEXT_PUBLIC_PROXMOX_TEMPLATE_VMID_RANGE`) free of other VMs. Template builds refuse a VMID that a VM outside the pool holds, but new instances do not check for one.
- If two of the storages are the same (e.g. `local` for both imports and backups), run both grants on it: roles on the same path add up.

Then set in `.env`:

```sh
PROXMOX_HOST=pve-01.example.com            # host or IP, the API is reached on port 8006
PROXMOX_NODE=pve-01
PROXMOX_POOL=hhn-cloud
PROXMOX_TOKEN_ID=hhn-cloud@pve!platform
PROXMOX_TOKEN_SECRET=<secret from token add>
```

### OPNsense

The platform only uses Kea DHCPv4: it reads the cloud subnet and its leases, adds and removes reservations, and applies the changes.

1. Under **System > Access > Users**, add a user:
   - **Username:** `hhn-cloud`
   - **Password:** generate a scrambled password, so the user cannot sign in to the web UI
   - **Full name:** `HHN Cloud`
   - **Comment:** `HHN Cloud platform API user`
   - **Privileges:** `Services: DHCP: Kea(v4)`
2. Use **Create and download API key for this user** in the user's commands and confirm. The downloaded file holds the key and the secret. OPNsense does not show the secret again, so store the file somewhere safe. Optionally, give the key a comment (`HHN Cloud platform API key`) in the **API keys** tab.
3. Check the key and look up the subnet UUID in one call:

   ```sh
   curl -sk -u "<key>:<secret>" https://<firewall>/api/kea/dhcpv4/search_subnet
   ```

   A list of subnets means it works: copy the cloud subnet's `uuid` into `OPNSENSE_SUBNET_UUID`. `401` means the key or secret is wrong, `403` that the user lacks the privilege.

Then set in `.env`:

```sh
OPNSENSE_API_ENDPOINT=https://<firewall>/api
OPNSENSE_API_KEY=<key>
OPNSENSE_API_SECRET=<secret>
OPNSENSE_SUBNET_UUID=<uuid from search_subnet>
OPNSENSE_CLOUD_NETWORK_VLAN_ID=<VLAN tag of the cloud network>
```

## Scripts

| Command           | What it does                                     |
| ----------------- | ------------------------------------------------ |
| `bun dev`         | Start the dev server                             |
| `bun build`       | Production build                                 |
| `bun start`       | Run migrations, then start the production server |
| `bun db:push`     | Pushes the current schema to the database        |
| `bun db:generate` | Generate a migration from schema changes         |
| `bun db:migrate`  | Apply migrations                                 |
| `bun db:studio`   | Open Drizzle Studio                              |
| `bun db:reset`    | Reset the database                               |

## Tests

```bash
bunx vp test run
```

Integration tests run against a real Postgres and need `TEST_DATABASE_URL`. Without it they are skipped. Pending migrations are applied to that database before the tests start, so an empty one works too. The `postgres-test` container keeps its data in memory and is empty after every restart.

```bash
docker compose up -d postgres-test
TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5433/hhn_test bunx vp test run
```

## Deployment

`bun start` applies pending migrations and runs the seed before starting the server, so a deploy only needs that one command plus the production environment variables.
