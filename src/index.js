require('dotenv').config();
const axios = require('axios');
const rateLimit = require('axios-rate-limit');
const { setupCache } = require('axios-cache-interceptor');

const userAgent = 'EveKillmailWebhook/1.0 (github.com/dustify/eve-killmail-webhook)';
const queueId = process.env.QUEUE_ID;
const filter = process.env.FILTER;

const client = rateLimit(axios.create({
    headers: {
        'User-Agent': userAgent
    }
}), {
    maxRPS: 1
});

const esiInstance = rateLimit(axios.create({
    baseURL: 'https://esi.evetech.net/latest',
    headers: {
        'User-Agent': userAgent
    }
}), {
    maxRPS: 10
});

const esiClient = setupCache(esiInstance);

async function getCharacterData(source) {
    let name = "NPC";
    let corporation = "";
    let alliance = "";

    if (source.character_id) {
        const response = await esiClient.get(`/characters/${source.character_id}`);
        name = response.data.name;
    }

    if (source.corporation_id) {
        const response = await esiClient.get(`/corporations/${source.corporation_id}`);
        corporation = response.data.ticker;
    }

    if (source.alliance_id) {
        const response = await esiClient.get(`/alliances/${source.alliance_id}`);
        alliance = response.data.ticker;
    }

    return {
        name,
        corporation,
        alliance
    };
}

async function sendDiscordWebhook(content) {
    try {
        await client.post(process.env.DISCORD_WEBHOOK_URL, { content });
        console.log('Sent Discord notification:', content);
    } catch (error) {
        console.error('Error sending Discord webhook:', error.message);
    }
}

async function execute() {
    while (true) {
        const response = await client.get(`https://zkillredisq.stream/listen.php?queueID=${queueId}&esi=y&filter=${filter}`, {
            headers: {
                'User-Agent': userAgent
            }
        });

        const data = response.data;

        if (!data?.attackers) {
            continue;
        }

        const victim = data.victim;
        const attacker = data.attackers.find(x => x.final_blow);

        const victimData = await getCharacterData(victim);
        const attackerData = await getCharacterData(attacker);

        const elements = [
            attackerData.name
        ];

        if (attackerData.corporation) {
            elements.push(`[${attackerData.corporation}]`);
        }

        if (attackerData.alliance) {
            elements.push(`[${attackerData.alliance}]`);
        }

        elements.push('>');

        elements.push(victimData.name);

        if (victimData.corporation) {
            elements.push(`[${victimData.corporation}]`);
        }

        if (victimData.alliance) {
            elements.push(`[${victimData.alliance}]`);
        }

        const content = `[${elements.join(' ')}](https://zkillboard.com/kill/${data.killmail_id})`;
        sendDiscordWebhook(content);
    }
}

// Start the loop if run directly
if (require.main === module) {
    console.log('Starting EVE Killmail Webhook Monitor...');

    execute();
}

module.exports = {
    sendDiscordWebhook,
    execute
};
