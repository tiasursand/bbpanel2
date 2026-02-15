const express = require('express');
const puppeteer = require('puppeteer-core');
const app = express();

app.use(express.json());

const CHROME_PATH = '/usr/bin/google-chrome'; // путь на Render

app.post('/get-token', async (req, res) => {
    const { cookies, proxy, url, awardId } = req.body;
    const log = [];

    const addLog = (msg) => {
        console.log(msg);
        log.push(msg);
    };

    try {
        addLog('Request received: ' + JSON.stringify({ proxy: !!proxy, url, awardId }));

        if (!cookies || !url) {
            addLog('Missing cookies or url');
            return res.status(400).json({ error: 'Missing cookies or url', log });
        }

        // Аргументы запуска
        const launchArgs = ['--no-sandbox', '--disable-setuid-sandbox'];
        if (proxy) {
            launchArgs.push(`--proxy-server=${proxy}`);
            addLog(`Using proxy: ${proxy}`);
        }

        addLog('Launching browser...');
        const browser = await puppeteer.launch({
            executablePath: CHROME_PATH,
            args: launchArgs,
            headless: true,
            defaultViewport: null
        });
        addLog('Browser launched');

        const page = await browser.newPage();

        // Устанавливаем куки
        addLog('Setting cookies...');
        if (Array.isArray(cookies)) {
            await page.setCookie(...cookies);
            addLog(`Set ${cookies.length} cookies`);
        } else {
            addLog('Cookies is not an array, skipping');
        }

        // Переходим на главную
        addLog('Navigating to bytick.com');
        await page.goto('https://www.bytick.com', { waitUntil: 'networkidle2', timeout: 30000 });
        addLog('Page loaded');

        // Переходим на целевую страницу
        addLog(`Navigating to ${url}`);
        await page.goto(url, { waitUntil: 'networkidle2', timeout: 60000 });
        addLog('Target page loaded');

        // Выполняем evaluate
        addLog('Executing page.evaluate...');
        const result = await page.evaluate(async (awardId) => {
            try {
                console.log('Fetching risk token...');
                const res1 = await fetch('https://www.bytick.com/x-api/segw/awar/v1/awarding', {
                    method: 'POST',
                    headers: { 'content-type': 'application/json' },
                    body: JSON.stringify({ awardID: awardId, spec_code: null, is_reward_hub: true }),
                    credentials: 'include'
                });
                const data1 = await res1.json();
                console.log('Risk token response:', data1);
                const riskToken = data1?.result?.risk_token || data1?.risk_token;

                if (!riskToken) {
                    throw new Error('No risk token: ' + JSON.stringify(data1));
                }

                console.log('Fetching act token...');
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
                console.log('Act token response:', data2);
                return data2?.result?.token_info?.token || null;
            } catch (e) {
                console.error('Evaluate error:', e);
                return { error: e.toString() };
            }
        }, awardId || 138736);

        addLog('Evaluate completed');
        await browser.close();
        addLog('Browser closed');

        if (result && result.error) {
            addLog('Error from evaluate: ' + result.error);
            res.status(500).json({ error: result.error, log });
        } else if (result) {
            addLog('Token obtained: ' + result);
            res.json({ success: true, token: result, log });
        } else {
            addLog('No token returned');
            res.status(500).json({ error: 'Failed to get token', log });
        }

    } catch (error) {
        addLog('Fatal error: ' + error.toString());
        console.error(error);
        res.status(500).json({ error: error.message, log });
    }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Service running on port ${PORT}`));
