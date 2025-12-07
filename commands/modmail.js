const { SlashCommandBuilder, PermissionFlagsBits } = require("discord.js");
const { commandshandler, banStore } = require("..");

module.exports = new commandshandler.command({
    type: 1,
    structure: new SlashCommandBuilder()
        .setName('modmail')
        .setDescription('ModMail manager.')
        .addSubcommand((sub) =>
            sub.setName('ban')
                .setDescription('Ban a user from using ModMail.')
                .addUserOption((opt) =>
                    opt.setName('user')
                        .setDescription('The user to ban.')
                        .setRequired(true)
                )
                .addStringOption((opt) =>
                    opt.setName('reason')
                        .setDescription('The reason of the ban.')
                        .setRequired(false)
                )
        )
        .addSubcommand((sub) =>
            sub.setName('unban')
                .setDescription('Unban a user from using ModMail.')
                .addUserOption((opt) =>
                    opt.setName('user')
                        .setDescription('The user to unban.')
                        .setRequired(true)
                )
        )
        .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
    run: async (client, interaction) => {

        if (!interaction.guild) {
            await interaction.reply({ content: 'This command can only be used in a server.', flags: 64 });
            return;
        }

        const { options } = interaction;

        switch (options.getSubcommand()) {
            case 'ban': {
                const user = options.getUser('user', true);
                const reason = options.getString('reason') || 'No reason was provided';

                if (banStore.has(user.id)) {
                    await interaction.reply({
                        content: 'That user is banned already.',
                        flags: 64
                    });

                    return;
                };

                banStore.add(user.id, interaction.guild.id, reason);

                await interaction.reply({
                    content: 'That user has been banned successfully.',
                    flags: 64
                });

                break;
            };

            case 'unban': {
                const user = options.getUser('user', true);

                if (!banStore.has(user.id)) {
                    await interaction.reply({
                        content: 'That user is not banned already.',
                        flags: 64
                    });

                    return;
                };

                banStore.remove(user.id);

                await interaction.reply({
                    content: 'That user has been unbanned successfully.',
                    flags: 64
                });

                break;
            };
        };

    }
});