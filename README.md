# Vespera Manager

Discord.js v14 bot with:
- Slash commands (`/line`, `/autoreact`, `/ticket`)
- Automatic image line per configured text channel
- Automatic reactions per configured text channel
- Select-menu ticket panel with configurable options, category and support role
- Ticket panel embeds with image and thumbnail
- `/clear amount` deletes up to 100 recent messages (messages older than 14 days cannot be bulk-deleted)
- `/lock [channel]` and `/unlock [channel]` lock/unlock text channels
- Ticket management commands from Discord
- JSON configuration persistence

## Setup
1. Create a Discord application and bot in the Discord Developer Portal.
2. Enable **Message Content Intent** in the Bot settings.
3. Invite the bot with scopes `bot` and `applications.commands`.
4. Grant permissions: View Channels, Send Messages, Embed Links, Attach Files, Add Reactions, Manage Channels, Read Message History.
5. Set environment variables:
   - `DISCORD_TOKEN` = bot token
   - `CLIENT_ID` = application ID
   - `GUILD_ID` = your server ID (optional; faster command registration for one server)
6. Run `npm install` then `npm start`.

## Important
- Keep the bot token secret. Never upload `.env` or your token to GitHub.
- If using a hosting panel, set environment variables in its Variables/Secrets section.
- `data/config.json` stores settings. Ensure the host keeps this folder persistent; ephemeral hosts may reset JSON data on redeploy.
- Slash commands may take time to appear when `GUILD_ID` is not set (global registration). Set `GUILD_ID` while testing.
- The bot must have permission to manage channels and create private ticket channels.
