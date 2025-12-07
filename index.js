const { CommandsHandler, EventsHandler } = require('horizon-handler');
const {
    Client,
    GatewayIntentBits,
    Partials,
    WebhookClient
} = require('discord.js');
require('colors');
require('dotenv').config();
const config = require("./config.js");

const client = new Client({
    intents: [
        Object.keys(GatewayIntentBits)
    ],
    partials: [
        Partials.Message,
        Partials.Channel,
        Partials.GuildMember,
        Partials.User
    ],
    presence: {
        activities: [{
            name: "DM me to create a mail!",
            type: 1,
            url: "https://twitch.tv/sharzydrawz"
        }]
    },
    shards: "auto"
});

const webhookClient = (config.logs.webhookURL || process.env.WEBHOOK_URL)
    ? new WebhookClient({ url: config.logs.webhookURL || process.env.WEBHOOK_URL })
    : null;

// In-memory bans store: keeps bans for current runtime only.
const banStore = {
    data: new Map(),
    add(userId, guildId, reason) {
        this.data.set(userId, { userId, guildId, reason });
    },
    remove(userId) {
        this.data.delete(userId);
    },
    get(userId) {
        return this.data.get(userId);
    },
    has(userId) {
        return this.data.has(userId);
    }
};

client.login(config.client.token || process.env.CLIENT_TOKEN).catch((e) => {
    console.error('Unable to connect to the bot, this might be an invalid token or missing required intents!\n'.red, e);
});

const commandshandler = new CommandsHandler('./commands/', false);
const eventshandler = new EventsHandler('./events/', false);

commandshandler.on('fileLoad', (command) => console.log('Loaded new command: ' + command.name));
eventshandler.on('fileLoad', (event) => console.log('Loaded new event: ' + event));

module.exports = {
    client,
    webhookClient,
    banStore,
    commandshandler,
    eventshandler
};

(async () => {
    await commandshandler.load();

    await eventshandler.load(client);
})();

process.on('unhandledRejection', (reason, promise) => {
    console.error("[ANTI-CRASH: unhandledRejection] An error has occured and been successfully handled:".yellow);

    console.error(promise, reason);
});

process.on("uncaughtException", (err, origin) => {
    console.error("[ANTI-CRASH: uncaughtException] An error has occured and been successfully handled:".yellow);

    console.error(err, origin);
});
