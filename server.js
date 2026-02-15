const express = require('express');
const puppeteer = require('puppeteer-core');
const app = express();

app.use(express.json());

// Путь к системному Chrome на Render (стандартный путь)
const CHROME_PATH = '/usr/bin/google-chrome';

app.post('/get-token', async (req, res) => {
    const { cookies, proxy, url, awardId } = req.body;

    if (!cookies || !url) {
        return res.status(400).json({ error: 'Missing cookies or url' });
    }

    let browser = null;
    try {
        const launchArgs = ['--no-sandbox', '--disable-setuid-sandbox'];
        if (proxy) {
            launchArgs.push(`--proxy-server=${proxy}`);
        }

        browser = await puppeteer.launch({
            executablePath: CHROME_PATH,
            args: launchArgs,
            headless: true,
            defaultViewport: null
        });

        const page = await browser.newPage();
        await page.goto('https://www.bytick.com', { waitUntil: 'networkidle2' });

        if (Array.isArray(cookies)) {
            await page.setCookie(...cookies);
        }

        await page.goto(url, { waitUntil: 'networkidle2', timeout: 60000 });

        const result = await page.evaluate(async (awardId) => {
            try {
                const res1 = await fetch('https://www.bytick.com/x-api/segw/awar/v1/awarding', {
                    method: 'POST',
                    headers: { 'content-type': 'application/json' },
                    body: JSON.stringify({ awardID: awardId, spec_code: null, is_reward_hub: true }),
                    credentials: 'include'
                });
                const data1 = await res1.json();
                const riskToken = data1?.result?.risk_token || data1?.risk_token;
                if (!riskToken) throw new Error('No risk token');

                const res2 = await fetch('https://www.bytick.com/x-api/user/public/risk/face/token', {
                    method: 'POST',
                    headers: {
                        'content-type': 'application/json;charset=UTF-8',
                        'platform': 'pc'
                    },
                    body: JSON.stringify({ risk_token: riskToken }),
                    credentials: 'include'
                });
                const data2 = await res2.json();
                return data2?.result?.token_info?.token || null;
            } catch (e) {
                return { error: e.toString() };
            }
        }, awardId || 138736);

        await browser.close();

        if (result && result.error) {
            res.status(500).json({ error: result.error });
        } else if (result) {
            res.json({ success: true, token: result });
        } else {
            res.status(500).json({ error: 'Failed to get token' });
        }

    } catch (error) {
        if (browser) await browser.close();
        console.error('Error:', error);
        res.status(500).json({ error: error.message });
    }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log('Service running'));