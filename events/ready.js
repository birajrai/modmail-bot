const { eventshandler, commandshandler } = require("..");
const config = require("../config");

module.exports = new eventshandler.event({
    event: 'clientReady',
    once: true,
    run: async (_, client) => {

        console.log('Logged in as: ' + client.user.displayName);

        await commandshandler.deploy(client, {
            REST: {
                version: '10'
            }
        });

        const guild = client.guilds.cache.get(config.modmail.guildId);

        if (!guild) {
            console.log('Invalid guild ID provided in config.js.');
            process.exit(1);
        };

        const category = guild.channels.cache.find((v) => v.id === config.modmail.categoryId || v.name === 'ModMail');

        if (!category) {
            console.log('Invalid category ID provided in config.js and unable to find a category named \'ModMail\'.');
            process.exit(1);
        };

        console.log('ModMail ready checks completed.');
    }
});