(function() {
    'use strict';

    function findPromptObject(startNode) {
        if (!startNode) return null;
        
        const visited = new Set();
        
        function search(node, depth = 0) {
            if (!node || depth > 20 || visited.has(node)) return null;
            visited.add(node);
            
            // Check current node props for prompt object
            if (node.memoizedProps && node.memoizedProps.prompt) {
                const p = node.memoizedProps.prompt;
                if (p.content || p.body) {
                    return p;
                }
            }
            if (node.pendingProps && node.pendingProps.prompt) {
                const p = node.pendingProps.prompt;
                if (p.content || p.body) {
                    return p;
                }
            }
            
            // Search sibling
            let res = search(node.sibling, depth + 1);
            if (res) return res;
            
            // Search child
            res = search(node.child, depth + 1);
            if (res) return res;
            
            // Search return (parent)
            res = search(node.return, depth + 1);
            if (res) return res;
            
            return null;
        }
        
        return search(startNode);
    }

    function getFullPromptFromFiber(card) {
        try {
            let reactKey = Object.keys(card).find(k => k.startsWith('__reactFiber') || k.startsWith('__reactInternalInstance'));
            
            if (!reactKey) {
                const childWithFiber = card.querySelector('*');
                if (childWithFiber) {
                    reactKey = Object.keys(childWithFiber).find(k => k.startsWith('__reactFiber') || k.startsWith('__reactInternalInstance'));
                    if (reactKey) {
                        card = childWithFiber;
                    }
                }
            }
            
            if (!reactKey) return null;
            
            const fiber = card[reactKey];
            const p = findPromptObject(fiber);
            if (p) {
                return {
                    title: p.title || '',
                    desc: p.description || '',
                    body: p.content || p.body || ''
                };
            }
        } catch (err) {
            console.error("Error traversing React Fiber:", err);
        }
        return null;
    }

    function injectAddButtons() {
        const cards = document.querySelectorAll('.prompt-card, [class*="prompt-card"], [class*="card"]');
        
        cards.forEach(card => {
            if (card.querySelector('.easy-folders-lodge-add-btn')) return;

            const codeEl = card.querySelector('code') || card.querySelector('pre');
            if (!codeEl) return;

            const btn = document.createElement('button');
            btn.className = 'easy-folders-lodge-add-btn';
            btn.textContent = 'Add to EasyFolders';
            
            btn.style.display = 'block';
            btn.style.margin = '0 auto 16px auto';
            btn.style.background = '#7c3aed';
            btn.style.color = '#ffffff';
            btn.style.border = 'none';
            btn.style.padding = '8px 16px';
            btn.style.borderRadius = '20px';
            btn.style.fontSize = '12px';
            btn.style.fontWeight = 'bold';
            btn.style.cursor = 'pointer';
            btn.style.boxShadow = '0 2px 6px rgba(0,0,0,0.2)';
            btn.style.transition = 'all 0.2s ease';

            btn.addEventListener('mouseenter', () => {
                btn.style.background = '#6d28d9';
                btn.style.transform = 'scale(1.05)';
            });

            btn.addEventListener('mouseleave', () => {
                btn.style.background = '#7c3aed';
                btn.style.transform = 'scale(1)';
            });

            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();

                // Retrieve untruncated prompt content using recursive React Fiber searcher
                let data = getFullPromptFromFiber(card);
                
                // Fallback to DOM parsing in the page context
                if (!data) {
                    let title = '';
                    const titleEl = card.querySelector('h3') || card.querySelector('.card-title') || card.querySelector('h2') || card.querySelector('.prompt-title');
                    if (titleEl) title = titleEl.textContent.trim();

                    let desc = '';
                    const descEl = card.querySelector('.prompt-description') || card.querySelector('.description') || card.querySelector('.card-description') || card.querySelector('p');
                    if (descEl) desc = descEl.textContent.trim();

                    let body = '';
                    const bodyEl = card.querySelector('code') || card.querySelector('pre') || card.querySelector('.prompt-body') || card.querySelector('.prompt-code');
                    if (bodyEl) body = bodyEl.textContent.trim();

                    data = { title, desc, body };
                }

                btn.textContent = 'Adding...';
                btn.disabled = true;

                const expectedTitle = data.desc || data.title || 'Imported Prompt';
                let resetFallback = null;

                // Listen for success event to reset button styling
                const successHandler = (evt) => {
                    if (evt.detail && evt.detail.title === expectedTitle) {
                        if (resetFallback) clearTimeout(resetFallback);
                        btn.textContent = 'Added to EasyFolders! ✓';
                        btn.style.background = '#10b981';
                        btn.style.cursor = 'default';
                        
                        document.removeEventListener('easyFoldersImportPromptSuccess', successHandler);
                        
                        setTimeout(() => {
                            btn.textContent = 'Add to EasyFolders';
                            btn.style.background = '#7c3aed';
                            btn.disabled = false;
                            btn.style.cursor = 'pointer';
                        }, 3000);
                    }
                };
                
                document.addEventListener('easyFoldersImportPromptSuccess', successHandler);
                resetFallback = setTimeout(() => {
                    document.removeEventListener('easyFoldersImportPromptSuccess', successHandler);
                    if (btn.disabled) {
                        btn.textContent = 'Add to EasyFolders';
                        btn.style.background = '#7c3aed';
                        btn.disabled = false;
                        btn.style.cursor = 'pointer';
                    }
                }, 8000);

                // Send parsed data to extension's content script context
                document.dispatchEvent(new CustomEvent('easyFoldersImportPrompt', {
                    detail: data
                }));
            });

            card.insertBefore(btn, card.firstChild);
        });
    }

    let observerTimer = null;
    const observer = new MutationObserver(() => {
        if (observerTimer) clearTimeout(observerTimer);
        observerTimer = setTimeout(() => {
            observerTimer = null;
            injectAddButtons();
        }, 150);
    });

    observer.observe(document.body, { childList: true, subtree: true });
    injectAddButtons();
})();
