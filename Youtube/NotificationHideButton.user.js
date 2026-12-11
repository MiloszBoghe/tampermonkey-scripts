// ==UserScript==
// @name         YouTube - One Click Hide Notifications
// @namespace    youtube-notification-hide
// @version      1.1
// @description  Adds a one-click hide button to YouTube notifications
// @author       MiloszBoghe
// @homepageURL  https://github.com/MiloszBoghe/tampermonkey-scripts
// @supportURL   https://github.com/MiloszBoghe/tampermonkey-scripts/issues
// @match        https://www.youtube.com/*
// @run-at       document-idle
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    // Add CSS without template literals
    const style = document.createElement('style');
    style.textContent = [
        'ytd-notification-renderer,',
        'ytd-comment-notification-renderer {',
        '    position: relative !important;',
        '}',
        '.tm-hide-notification {',
        '    position: absolute;',
        '    right: 12px;',
        '    top: 42px;',
        '    z-index: 100;',
        '    width: 28px;',
        '    height: 28px;',
        '    border: none;',
        '    border-radius: 50%;',
        '    background: transparent;',
        '    color: #aaa;',
        '    font-size: 23px;',
        '    cursor: pointer;',
        '    display: flex;',
        '    align-items: center;',
        '    justify-content: center;',
        '}',
        '.tm-hide-notification:hover {',
        '    background: rgba(255,255,255,.15);',
        '    color: white;',
        '}',
        '.tm-hide-notification:disabled {',
        '    opacity: .4;',
        '    cursor: wait;',
        '}'
    ].join('\n');

    document.head.appendChild(style);

    const sleep = ms =>
        new Promise(resolve => setTimeout(resolve, ms));

    function findHideAction() {
        const items = document.querySelectorAll(
            'ytd-menu-service-item-renderer, ' +
            'tp-yt-paper-item, ' +
            '[role="menuitem"]'
        );

        return Array.from(items).find(item => {
            const text = item.textContent.trim().toLowerCase();
            const rect = item.getBoundingClientRect();

            return rect.width > 0 &&
                   rect.height > 0 &&
                   (
                       text.includes('hide this notification') ||
                       text.includes('deze melding verbergen') ||
                       text.includes('melding verbergen')
                   );
        });
    }

    async function hideNotification(notification, button) {
        button.disabled = true;

        const menuButton = notification.querySelector(
            'ytd-menu-renderer button, ' +
            'ytd-menu-renderer yt-icon-button, ' +
            'ytd-menu-renderer [role="button"]'
        );

        if (!menuButton) {
            console.warn('[YT Hide] Menu button not found');
            button.disabled = false;
            return;
        }

        // Open the notification's three-dot menu
        menuButton.click();

        // Wait for YouTube to render its menu
        let hideAction = null;

        for (let i = 0; i < 30; i++) {
            hideAction = findHideAction();

            if (hideAction) {
                break;
            }

            await sleep(50);
        }

        if (hideAction) {
            // Execute YouTube's actual hide action
            hideAction.click();
        } else {
            console.warn('[YT Hide] Hide action not found');

            document.dispatchEvent(
                new KeyboardEvent('keydown', {
                    key: 'Escape',
                    code: 'Escape',
                    keyCode: 27,
                    bubbles: true
                })
            );
        }

        button.disabled = false;
    }

    function addButtons() {
        const notifications = document.querySelectorAll(
            'ytd-notification-renderer, ' +
            'ytd-comment-notification-renderer'
        );

        notifications.forEach(notification => {
            if (notification.querySelector('.tm-hide-notification')) {
                return;
            }

            const button = document.createElement('button');

            button.className = 'tm-hide-notification';
            button.textContent = '×';
            button.title = 'Hide this notification';

            button.setAttribute(
                'aria-label',
                'Hide this notification'
            );

            button.addEventListener('click', event => {
                event.preventDefault();
                event.stopPropagation();

                hideNotification(notification, button);
            });

            notification.appendChild(button);
        });
    }

    // Watch for dynamically loaded YouTube notifications
    let scheduled = false;

    const observer = new MutationObserver(() => {
        if (scheduled) {
            return;
        }

        scheduled = true;

        requestAnimationFrame(() => {
            scheduled = false;
            addButtons();
        });
    });

    observer.observe(document.body, {
        childList: true,
        subtree: true
    });

    // Initial scan
    addButtons();

})();