const { EmbedBuilder, ButtonBuilder, ButtonStyle, ActionRowBuilder, roleMention } = require("discord.js");
const { eventshandler, webhookClient, banStore } = require("..");
const config = require("../config");
const { time, permissionsCalculator } = require("../functions");

const set = new Set();

// Extract user id from a channel name formatted as <slug>-<userId>
const getUserIdFromChannelName = (name) => {
    const match = name.match(/(\d{17,20})$/);
    return match ? match[1] : null;
};

// Create a channel-safe name that ends with the user id for lookup
const buildChannelName = (username, userId) => {
    const base = username.toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/--+/g, '-').replace(/^-+|-+$/g, '') || 'user';
    const trimmed = base.slice(0, 80);
    return `${trimmed}-${userId}`.slice(0, 100);
};

const findMailChannelForUser = (guild, categoryId, userId) => {
    return guild.channels.cache.find((ch) => ch.parentId === categoryId && getUserIdFromChannelName(ch.name) === userId);
};

module.exports = new eventshandler.event({
    event: 'messageCreate',
    run: async (client, message) => {

        if (message.author.bot) return;

        const guild = client.guilds.cache.get(config.modmail.guildId);
        const category = guild.channels.cache.find((v) => v.id === config.modmail.categoryId || v.name === 'ModMail');

        // Only fetch members if needed, not on every message
        // await guild.members.fetch();

        if (message.guild) {
            if (message.channel.parentId !== category?.id) return;

            const userId = getUserIdFromChannelName(message.channel.name);

            if (!userId) {
                await message.reply({
                    content: 'Unable to determine the mail author from this channel name. Please recreate the ticket.'
                });
                console.error(`[ModMail] Could not extract user id from channel name: ${message.channel.name}`);
                return;
            }

            const user = await client.users.fetch(userId).catch(() => null);

            if (!user) {
                await message.reply({
                    content: 'The author of the mail was not found, you can delete this ticket.'
                });
                console.error(`[ModMail] User not found for authorId: ${userId}`);
                return;
            }

            const perms = permissionsCalculator(message.member);

            const embed = new EmbedBuilder()
                .setAuthor({
                    name: message.author.displayName + ` [${perms}]`,
                    iconURL: message.author.displayAvatarURL()
                })
                .setDescription(message.content?.length > 0 ? message.content : null)
                .setColor('Blurple');

            let attachmentError = false;
            if (message.attachments?.size) {
                const imageAttachment = message.attachments.find(attachment => attachment.contentType && attachment.contentType.startsWith('image/'));
                if (imageAttachment) {
                    embed.setImage(imageAttachment.proxyURL);
                } else {
                    for (const attachment of message.attachments.values()) {
                        try {
                            await user.send({ files: [attachment] });
                        } catch (err) {
                            attachmentError = true;
                            console.error(`[ModMail] Failed to send attachment to user:`, err);
                        }
                    }
                }
            }

            try {
                await user.send({ embeds: [embed] });
            } catch (err) {
                await message.reply({
                    content: 'The user has their DMs closed, or they blocked me!'
                });
                console.error(`[ModMail] Failed to send DM to user:`, err);
                return;
            }

            if (attachmentError) {
                await message.reply({
                    content: 'Some attachments could not be delivered to the user.'
                });
            }

            await message.react('📨').catch((err) => {
                console.error(`[ModMail] Failed to react to message:`, err);
            });
        } else {
            const bannedCheckr = banStore.get(message.author.id);

            if (bannedCheckr) {
                await message.reply({
                    content: 'You are currently banned for using the ModMail system.\n\n**Reason**: ' + bannedCheckr?.reason || 'No reason was provided.'
                });

                return;
            };

            const channel = findMailChannelForUser(guild, category?.id, message.author.id);

            if (!channel) {
                if (set.has(message.author.id)) {
                    await message.reply({
                        content: 'There is a currently request waiting for your response, please wait until it expires.'
                    });

                    return;
                };

                const buttons = [
                    new ButtonBuilder()
                        .setCustomId('create')
                        .setLabel('Create')
                        .setStyle(ButtonStyle.Primary),
                    new ButtonBuilder()
                        .setCustomId('cancel')
                        .setLabel('Cancel')
                        .setStyle(ButtonStyle.Secondary)
                ];

                set.add(message.author.id);

                const sent = await message.reply({
                    content: `You\'re about to create a new mail with the details from the replied message, are you sure about that?\nYou have 15 seconds to select one of the buttons below. (${time(Date.now() + 15000, 'R')})`,
                    components: [
                        new ActionRowBuilder()
                            .addComponents(
                                buttons
                            )
                    ]
                });

                const collector = message.channel.createMessageComponentCollector({
                    time: 15000,
                    filter: (i) => i.user.id === message.author.id
                });

                collector.on('collect', async (i) => {
                    collector.stop();

                    set.delete(message.author.id);

                    switch (i.customId) {
                        case 'create': {
                            const permissions = [
                                {
                                    id: guild.roles.everyone.id,
                                    deny: ['ViewChannel']
                                }
                            ];

                            for (const role of config.modmail.staffRoles) {
                                const fetched = guild.roles.cache.get(role);

                                if (fetched) permissions.push({
                                    id: role,
                                    allow: ['ViewChannel', 'SendMessages', 'AttachFiles']
                                });
                            };

                            let newchannel;
                            try {
                                newchannel = await guild.channels.create({
                                    name: buildChannelName(message.author.username, message.author.id),
                                    nsfw: false,
                                    type: 0,
                                    parent: category.id,
                                    permissionOverwrites: permissions
                                });
                            } catch (err) {
                                await sent.edit({
                                    content: 'Failed to create modmail channel due to rate limits or permissions. Please try again later.',
                                    components: []
                                });
                                console.error(`[ModMail] Failed to create channel:`, err);
                                return;
                            }

                            await sent.edit({
                                content: null,
                                embeds: [
                                    new EmbedBuilder()
                                        .setTitle(`${guild.name} - ModMail`)
                                        .setDescription('Thank you for creating a new mail, a staff member should respond to your ticket any time soon!')
                                        .setFooter({
                                            text: 'Time: ' + new Date().toLocaleString()
                                        })
                                        .setColor('Blurple')
                                ],
                                components: []
                            });

                            await i.reply({
                                content: 'Your mail has been successfully created!',
                                flags: 64
                            });

                            const embed = new EmbedBuilder()
                                .setTitle(`New mail`)
                                .addFields(
                                    {
                                        name: `Author`,
                                        value: `${message.author.displayName} (\`${message.author.id}\`)`
                                    },
                                    {
                                        name: `Message`,
                                        value: `${message.content?.length > 0 ? message.content : '(None)'}`
                                    }
                                )
                                .setColor('Blurple');

                            if (message.attachments?.size) {
                                const imageAttachment = message.attachments.find(attachment => attachment.contentType.startsWith('image/'));
                                if (imageAttachment) {
                                    embed.setImage(imageAttachment.proxyURL);
                                } else {
                                    message.attachments.forEach(attachment => {
                                        newchannel.send({ files: [attachment] });
                                    });
                                };
                            };

                            await newchannel.send({
                                content: config.modmail.mentionStaffRolesOnNewMail ? config.modmail.staffRoles.map((v) => roleMention(v)).join(', ') : null,
                                embeds: [
                                    embed
                                ],
                                components: [
                                    new ActionRowBuilder()
                                        .addComponents(
                                            new ButtonBuilder()
                                                .setCustomId('close')
                                                .setLabel('Close mail')
                                                .setStyle(ButtonStyle.Primary)
                                        )
                                ]
                            }).then(async (sent) => await sent.pin());

                            if (webhookClient === null) return;

                            await webhookClient.send({
                                embeds: [
                                    new EmbedBuilder()
                                        .setTitle('New mail created')
                                        .setDescription(`<@${message.author.id || '000000000000000000'}>'s mail has been created.\n\n**Executed by**: ${message.author.displayName} (${message.author.toString()})\n**Date**: ${time(Date.now(), 'f')} (${time(Date.now(), 'R')})`)
                                        .setFooter({ text: guild.name + '\'s  logging system' })
                                        .setColor('Green')
                                ]
                            });

                            break;
                        };

                        case 'cancel': {
                            await i.reply({
                                content: 'The request has been cancelled.',
                                flags: 64
                            });

                            await sent.edit({
                                components: [
                                    new ActionRowBuilder()
                                        .addComponents(
                                            buttons.map((v) =>
                                                v.setStyle(ButtonStyle.Secondary)
                                                    .setDisabled(true)
                                            )
                                        )
                                ]
                            });

                            break;
                        };
                    };
                });

                collector.on('end', async () => {
                    if (collector.endReason === 'time') {
                        set.delete(message.author.id);

                        await sent.edit({
                            components: [
                                new ActionRowBuilder()
                                    .addComponents(
                                        buttons.map((v) =>
                                            v.setStyle(ButtonStyle.Secondary)
                                                .setDisabled(true)
                                        )
                                    )
                            ]
                        });
                    };
                });

            } else {
                const embed = new EmbedBuilder()
                    .setAuthor({
                        name: message.author.displayName,
                        iconURL: message.author.displayAvatarURL()
                    })
                    .setDescription(message.content?.length > 0 ? message.content : null)
                    .setColor('Blurple');

                if (message.attachments?.size) {
                    const imageAttachment = message.attachments.find(attachment => attachment.contentType.startsWith('image/'));
                    if (imageAttachment) {
                        embed.setImage(imageAttachment.proxyURL);
                    } else {
                        message.attachments.forEach(attachment => {
                            channel.send({ files: [attachment] });
                        });
                    }
                }

                await channel.send({
                    embeds: [
                        embed
                    ]
                }).catch(null);

                await message.react('📨');
            };
        };

    }
});