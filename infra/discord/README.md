# Community Discord, as code

OpenTofu (or Terraform) config for the Des Moines tech community Discord server. It builds the server from `data/groups.yaml`, the same file the website uses, so the website and Discord stay in step. A group gets its own section of the server when its entry has `discord: true`:

```yaml
- id: cijug
  name: Central Iowa Java Users Group
  short: CIJUG
  meetup: https://www.meetup.com/central-iowa-java-users-group/
  discord: true
```

A group that already runs its own server gets a smaller section instead: give `discord:` the invite link to that server, as the group publishes it.

```yaml
- id: secdsm
  short: SecDSM
  discord: https://discord.com/invite/aqcDKzVYw3
```

Its section has only `#<tag>-announcements`, which follows their server's announcement channel (see "Following a group's own server"), and whose topic sends people to their server to talk. There's no chat and no organizer role, so we don't start a second community next to theirs. Members still pick it in onboarding like any other group, which is the only way most of them would find it.

## What it builds

- **Start Here** (read-only): `#rules`, `#announcements`, `#events`, `#local-links`.
  - `#local-links` holds one Components V2 card listing where else local tech people talk (groups' own servers and the like), posted and edited by `scripts/discord-local-links.mjs` after each apply from `local-links.yaml`. AutoMod stops members posting invite links, so this is where those links live. Invites in it must never expire; the YAML says how to check.
  - `#events` is a forum with one post per upcoming event on dsmtechevents.com, which members reply in but can't start. Each post is one Components V2 card: its title carries the day, the hours, the group and the event (a V2 post shows only its title and first image in the forum's list); the card has one picture (the event's photo, else the group's logo), the place with a Directions button, the group's whole write-up, and when it starts, with a button to the event's own page (Meetup, Luma and the like), where people RSVP. `scripts/discord-events.mjs` makes and edits the posts after each refresh (the `discord-events` job in `refresh.yml`; `docs/decisions/0007`), so they're never edited by hand. Discord can only sort a forum by newest post or latest reply, not by event date, so the same script keeps one pinned, locked post, "Coming up", listing the next two weeks soonest first, each line linking to its event's post. `#rules` holds one message posted by the bot from `rules.md`; edit that file and apply to change it (the message is edited in place, with no new post or ping).
- **Community** (anyone posts): `#general`, `#introductions`, `#jobs` (forum), `#show-and-tell` (forum), `#off-topic`
- **Organizers** (hidden; every organizer role can see it, and so can `Organizer`, the role for organizers whose group has no section here): `#organizers`, one room for the organizers of all groups. It holds a pinned guide posted by the bot from `organizers.md`, edited in place like the rules.
- **Admins** (hidden): `#mod-updates`
- **For each group with `discord: true`**, a category named after the group's `short` name, containing:
  - `#<tag>-announcements`: only organizers post. `<tag>` is the group's `short` name, lowercased with spaces and punctuation dropped (`SMOTU` gives `#smotu-chat`). Changing `short` renames the channels in place, history kept.
  - `#<tag>-chat`
  - `<short> member` role (e.g. "CIJUG member"): given by onboarding, not mentionable by members. No color: Discord colors a name by the highest colored role, so with one color per group most names would show whichever group sits on top, and that group would look favored.
  - `<short> organizer` role: no server-wide powers, and no block of its own in the member list (blocks show in role order, so one group's organizers would always sit on top). Inside its own category it can delete and pin messages, manage threads, and ping its member role. Discord has no permission for pinging one role only, so it can also ping @everyone, @here and other groups' roles there; organizers should ping only their own members.
    - It can add channels to its category, and rename or delete the ones it adds; OpenTofu doesn't track those. They're always public: organizers can't change permissions, so they can't make a private channel. There are no private group channels on purpose; the shared `#organizers` is the only organizers-only space, and every group's organizers and the admins can see it. The organizer guide asks that their names start with the group's tag (`cijug-study-group`); Discord can't enforce names. It can't rename or delete `#<tag>-announcements` or `#<tag>-chat`: each has its own overwrite denying Manage Channels, since a deleted one loses its history and breaks every plan.
    - Discord ties creating channels in a category to managing the category, so organizers could delete the category itself (it asks them to type its name first). Its channels then fall out of it, and plans fail with "Failed to fetch channel". To rebuild it: `tofu state rm 'discord_category_channel.group["<id>"]'`, then apply; the apply makes a new category and moves its two channels back. Channels an organizer added have to be moved back by hand.
    - Removing a group through this repo deletes its two channels and its category. Channels its organizers added are left outside any category; delete them by hand.
  - The chat channel's topic links to the group's own page (`meetup`, else `website` or `eventbrite`), where people RSVP.
- **For each group with an invite link**, a category named after the group's `short` name, containing only `#<tag>-announcements` (read-only for everyone; the followed server's posts arrive through a webhook Discord adds). It's a text channel, not an announcement channel: Discord's Follow only offers text channels as a destination and the `<short> member` role. Its onboarding answer says the announcements come from their own Discord.
- **Onboarding**:
  - the nine Start Here and Community channels as defaults. Discord asks for at least 7, with 5 that members can post in (`#events` doesn't count, since members only reply there), so removing one of the five breaks onboarding.
  - one question, "Which user groups do you want to follow?", with an answer per group, A to Z, that grants the group's category and member role
  - Set by `scripts/discord-onboarding.mjs`, not OpenTofu: the discord workflow runs it after each apply, from the `onboarding` output.

## Still done by hand

- Turn on Community mode, choosing `#rules` as the rules channel and `#mod-updates` as the updates channel (Server Settings > Enable Community). See "First run" below for when.
- Name the server **Des Moines Tech**, give it the site's icon (`public/icons/icon-512.png`) and this description, in Server Settings > Overview (or once through the API). The provider could only set these by owning the server's other settings too.

    > Des Moines tech between meetups: developers, designers, PMs, recruiters and students in central Iowa.
- Write the Server Guide (Server Settings > Onboarding > Server Guide):
  - Welcome message: two sentences, ending with the Channels & Roles line under "Joining and leaving groups".
  - New member to-dos: read `#rules`, say hi in `#introductions`, pick your groups in Channels & Roles.
  - No resource pages. Discord takes a resource page's channel out of the channel list and Browse Channels, so it can then only be opened from the guide; `#rules` and `#local-links` were hidden that way until 2026-11-17.
- Safety (Server Settings > Safety Setup):
  - Safety alerts channel: `#mod-updates`.
  - Raid protection on, with CAPTCHA for suspicious joins.
  - AutoMod (in Safety Setup). No role exemptions, so nothing to update when groups change; Discord already skips anyone with Administrator or Manage Server. The provider has no AutoMod, but Discord's API does, except for editing the built-in mention spam rule before it has been saved once in the app:
    - Mention spam: block at about 8 mentions, alert in `#mod-updates`, and time out for an hour.
    - Suspected spam content: block.
    - Commonly flagged words: slurs and sexual content on, profanity off.
    - Custom keywords, block and alert: `discord.gg/*`, `discord.com/invite/*`, `free nitro`, `steam gift`, `airdrop`, `seed phrase`.
    - "No @everyone or @here": custom keywords `@everyone` and `@here`, block with the message "Pings to the whole server aren't allowed. Organizers: ping your group's member role instead." and alert. Organizers can mention everyone inside their section (see their role above), so this stops a slip from pinging the whole server.
  - Require 2FA for moderation, once the account that owns the bot has 2FA on; without it, applies can start failing.
- Bot (Developer Portal > Bot): turn Public Bot off, and leave every privileged intent off. OpenTofu only calls Discord's REST API and needs none.
- Set up the `#jobs` forum (Edit Channel). The provider can't: it ignores a forum's `topic` and has no tags, layout, sort order or slowmode. Discord's API can set all of them.
  - Post guidelines:

    > **Tag your post Hiring or Looking.**
    >
    > **Hiring:** one post per role. Include the company, role, on-site, hybrid or remote, salary range, and a link to apply. Agencies welcome: say you're an agency, and name the client if you can.
    >
    > **Looking:** say what you do, what you want next, and on-site, hybrid or remote. Students and career-changers welcome: say what you're learning and what role or internship you want.
    >
    > No "DM me for details".

  - Tags: 💼 `Hiring` and 👀 `Looking`, with "Require people to select tags when posting" on, so every post has one.
  - List layout, sorted by newest post, and a 1-hour slowmode on new posts: enough to stop a flood, while a recruiter with a few roles can still post them all in a day.
- Set up the `#events` forum: post guidelines "One post per event on dsmtechevents.com, kept up to date automatically. Reply to say you're going, find a ride, or share slides afterwards. RSVP on the group's page, linked in each post.", a 🙋 default reaction, and list layout.
- Set up the `#show-and-tell` forum's post guidelines the same way:

    > One post per project, talk or write-up. Say what it is, add a link, and say what feedback you'd like.

  and a 🔥 default reaction, so anyone can cheer a post with one tap.
- Give people their Admin and organizer roles. Admin has the Administrator permission, is the only role with its own block in the member list, and anyone can ping it.
  - An organizer asks an admin for their role (the rules say how to reach one). Check that they're listed as an organizer on the group's Meetup page, then give them `<short> organizer` in Server Settings > Members. If their group has no section of its own (it talks on its own server, hasn't asked for one, or it's a conference), give them `Organizer` instead: it only lets them see `#organizers`. To step down or hand over, they tell an admin in `#organizers` (the pinned guide says so).
- Keep the bot's role at the top of the role list, with Admin right under it (Server Settings > Roles; the provider can't order roles). A role can only manage roles below it. The group roles' order doesn't matter, since nothing else shows it.

## Following a group's own server

For a group with an invite link, after the apply that makes its section:

1. Ask the group's organizers first, and which of their channels is worth following. Following needs no permission from them, but our server shows in their channel's follower list.
2. Join their server, open that announcement channel, click **Follow**, and pick `#<tag>-announcements` here. It takes someone in both servers with Manage Webhooks here (an admin); the bot isn't in theirs, so it can't.
3. Only posts they **Publish** in that channel are copied. If they unfollow or delete the channel, ours goes quiet; nothing breaks.

## Joining and leaving groups

Members do this themselves. Onboarding asks "Which user groups do you want to follow?" when they join, and they can change their answer at any time under **Channels & Roles**, at the top of the channel list. Ticking a group gives them its member role and its category; unticking takes both away.

People new to Discord won't find Channels & Roles on their own, so say where it is in three places:

- **Server Guide**: a new member to-do and a line in the welcome message.
- **`#rules`**: one line at the end.
- **`#announcements`**: a post whenever a group is added.

Wording to paste:

> Want to follow another user group, or stop following one? Click **Channels & Roles** at the top of the channel list and tick or untick it.

## Adding a group

1. Add `discord: true` to the group's entry in `data/groups.yaml`, in a pull request. The `discord` check on the PR shows what will change in Discord.
2. Merge it. The workflow applies it: it creates the group's category, channels and roles, adds it as an answer to the onboarding question, and applies again to put the new channels in order.
3. Existing members aren't asked again. Post in `#announcements` that the group is here and how to join it (see above).

Onboarding is set by `scripts/discord-onboarding.mjs` after each apply, so anything changed by hand in Server Settings > Onboarding is put back. Change the default channels in `onboarding.tf`, and the groups in `groups.yaml`. Members' picks are saved against each answer's Discord ID, and the script keeps every answer's ID, finding it by the group's member role. So a group added anywhere in the alphabet, or removed, never moves anyone's picks onto another group. (The OpenTofu provider keeps IDs by position, which is why it no longer manages onboarding.)

A group's `id` must not change once it has a Discord section. Everything for the group is keyed by it, so a new `id` deletes the group's channels, with their history, and creates new ones.

Don't delete a managed channel or the rules message by hand. The provider then fails every plan with "Failed to fetch channel" until it is removed from the state with `tofu state rm '<address>'`, after which an apply creates it again.

## Running it

1. Create a bot in the [Discord Developer Portal](https://discord.com/developers/applications). Name it **DSM Tech** and give it the site's icon (`public/icons/icon-512.png`) under Bot; members see both on every message it posts.
2. Invite the bot with this link, filling in its application ID:
   `https://discord.com/oauth2/authorize?client_id=<application id>&scope=bot&permissions=8`

   `8` is Administrator. The bot needs it because the read-only and hidden channels deny things to @everyone, and those denials apply to the bot as well: it can't see a hidden category, and Discord won't let it set a channel permission it has lost there. Administrator is the only permission that skips channel rules. It also makes the token a full admin key for the server, so keep it out of files and chat, and reset it in the Developer Portal if it leaks.
3. Drag the bot's role above every role it will manage (Server Settings > Roles).
4. Set the secrets in your shell, never in a file (see "State" for the R2 ones):

   ```sh
   export DISCORD_TOKEN=...          # the bot token
   export AWS_ACCESS_KEY_ID=...      # R2 key pair
   export AWS_SECRET_ACCESS_KEY=...
   export AWS_ENDPOINT_URL_S3=https://<cloudflare account id>.r2.cloudflarestorage.com
   ```

   On a Mac, keep them in the keychain and read them per shell, e.g. `export DISCORD_TOKEN=$(security find-generic-password -s dsm-tech-discord-bot -w)`. To store one without it landing in your shell history, run `security add-generic-password -a "$USER" -s <name> -w` in Terminal and paste at the prompt.
5. Run `tofu init` in this folder.

### First run

Announcement channels and onboarding only exist on a Community server, and Community mode needs the rules and updates channels to exist first. So the first run has three steps:

```sh
# 1. Just the two channels Community mode asks for
tofu apply -var server_id=<server id> \
  -target=discord_text_channel.rules -target=discord_text_channel.mod_updates
```

2. Server Settings > Enable Community: choose `#rules` and `#mod-updates`.

```sh
# 3. Everything else
tofu apply -var server_id=<server id>
```

4. Run `tofu apply` once more. Discord ignores a channel's position when creating it, so this second run moves channels into their configured order. A plan after that should say "No changes".
5. Delete the starter channels Discord made with the server ("Text Channels", "Voice Channels" and what's in them). This config doesn't manage them, and they sort above Start Here.

### After that: GitHub Actions

`.github/workflows/discord.yml` runs every change from here on:

- **On a pull request** that touches `infra/discord/`, `data/groups.yaml` or the workflow, it plans and puts the result in the run's summary (the check's **Summary** page). If the plan deletes a channel or a member role, it fails unless the PR has the `discord-destroy` label: deleted messages and memberships can't come back.
- **On a merge to `main`**, or run by hand from the Actions tab, it applies, and keeps applying until a plan is clean (a new channel needs a second apply to take its position).

It reads these from the `discord` environment (Settings > Environments > discord):

| Name | Kind | Value |
|---|---|---|
| `DISCORD_TOKEN` | secret | the bot token |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | secret | the R2 key pair (see "State") |
| `AWS_ENDPOINT_URL_S3` | variable | `https://<cloudflare account id>.r2.cloudflarestorage.com` |
| `DISCORD_SERVER_ID` | variable | the server's ID |

Running it from a laptop still works the same way (`tofu plan` / `tofu apply -var server_id=<server id>`). An apply there takes the same lock in R2, so it can't overlap with the workflow's. After applying from a laptop, set onboarding as the workflow does (with `DISCORD_SERVER_ID` set too):

```sh
tofu output -json onboarding > /tmp/onboarding.json
node ../../scripts/discord-onboarding.mjs --from /tmp/onboarding.json
```

## State

OpenTofu's record of what it built (which Discord IDs belong to which resource) lives in Cloudflare R2: bucket `dsmtechevents-tofu-state`, key `discord/terraform.tfstate`. While an apply runs it holds a lock file next to it, so two applies can't overlap. The state holds Discord IDs and names, not the bot token.

The R2 key pair comes from Cloudflare > R2 > Manage API tokens: an Account API token with **Object Read & Write**, limited to that bucket.

Point it at a fresh server first. The current playground server has hand-made channels and roles that this config doesn't know about, and applying would replace its onboarding.
