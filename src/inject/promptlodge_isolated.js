(function() {
    'use strict';

    // Listen for custom event from the page context script to save prompts
    document.addEventListener('easyFoldersImportPrompt', (e) => {
        const { title, desc, body } = e.detail;

        const promptTitle = desc || title || 'Imported Prompt';
        const promptBody = body || 'No prompt content found';

        // One-word codename generator
        let codename = promptTitle.toLowerCase().replace(/[^a-z0-9\s]/g, '').trim().split(/\s+/)[0];
        if (!codename) codename = 'prompt';
        if (codename.length > 15) codename = codename.slice(0, 15);

        // Add to EasyFolders storage
        chrome.storage.local.get(['easyFoldersPrompts'], (result) => {
            const prompts = Array.isArray(result.easyFoldersPrompts) ? result.easyFoldersPrompts : [];

            // Ensure unique codename
            let uniqueCodename = codename;
            let counter = 1;
            while (prompts.some(p => (p.codename || '').toLowerCase() === uniqueCodename.toLowerCase())) {
                uniqueCodename = `${codename}${counter}`;
                counter++;
            }

            const now = Date.now();
            const newPrompt = {
                id: `prompt_${now}_${Math.random().toString(36).slice(2, 7)}`,
                title: promptTitle,
                codename: uniqueCodename,
                body: promptBody,
                pinned: false,
                created: now,
                updatedAt: now
            };

            prompts.push(newPrompt);

            chrome.storage.local.set({ easyFoldersPrompts: prompts }, () => {
                // Dispatch success back to the page context to update button state
                document.dispatchEvent(new CustomEvent('easyFoldersImportPromptSuccess', {
                    detail: { title: promptTitle }
                }));
            });
        });
    });
})();
