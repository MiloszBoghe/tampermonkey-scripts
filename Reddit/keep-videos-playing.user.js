// ==UserScript==
// @name         Reddit - Keep Videos Playing
// @namespace    local.reddit.keep-playing
// @version      1.3.0
// @description  Prevent Reddit videos from pausing when switching tabs or scrolling to comments.
// @author       MiloszBoghe
// @homepageURL  https://github.com/MiloszBoghe/tampermonkey-scripts
// @supportURL   https://github.com/MiloszBoghe/tampermonkey-scripts/issues
// @match        https://reddit.com/*
// @match        https://*.reddit.com/*
// @run-at       document-start
// @grant        none
// @sandbox      raw
// @noframes
// ==/UserScript==

(() => {
    'use strict';

    const realHidden = Object.getOwnPropertyDescriptor(
        Document.prototype, 'hidden'
    )?.get;

    Object.defineProperty(document, 'hidden', {
        configurable: true,
        get: () => false
    });

    Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        get: () => 'visible'
    });

    window.addEventListener('visibilitychange', event => {
        event.stopImmediatePropagation();
    }, true);

    window.addEventListener('blur', event => {
        if (event.target === window) {
            event.stopImmediatePropagation();
        }
    }, true);

    const onPostPage = () =>
        /\/comments\/[^/]+(?:\/|$)/i.test(location.pathname) ||
        !!document.querySelector('shreddit-comment-tree');

    let userAction = -Infinity;
    let lastScroll = -Infinity;

    for (const type of ['pointerdown', 'click']) {
        window.addEventListener(type, event => {
            if (event.isTrusted) {
                userAction = performance.now();
            }
        }, true);
    }

    window.addEventListener('keydown', event => {
        if (!event.isTrusted) return;

        if (
            ['MediaPause', 'MediaPlayPause', 'k', 'K']
                .includes(event.key) ||
            event.composedPath().some(node =>
                node instanceof HTMLVideoElement ||
                /^shreddit-.*(?:video|player)/
                    .test(node?.localName || '')
            )
        ) {
            userAction = performance.now();
        }
    }, true);

    for (const type of ['scroll', 'wheel', 'touchmove']) {
        window.addEventListener(type, () => {
            lastScroll = performance.now();
        }, { capture: true, passive: true });
    }

    const manualAction = () =>
        performance.now() - userAction < 500;

    const recentScroll = () =>
        performance.now() - lastScroll < 1800;

    const proto = HTMLMediaElement.prototype;
    const nativePause = proto.pause;
    const nativePlay = proto.play;

    const tracked = new WeakMap();
    const activeVideos = new Set();

    const log = (...args) => console.log('[RKP]', ...args);

    // Track videos inside shadow DOM.
    const watchRoot = root => {
        root.addEventListener('play', event => {
            if (event.target instanceof HTMLVideoElement) {
                track(event.target);
            }
        }, true);
    };

    const attachShadow = Element.prototype.attachShadow;

    Element.prototype.attachShadow = function (...args) {
        const root = attachShadow.apply(this, args);
        watchRoot(root);
        return root;
    };

    const ancestors = element => {
        const chain = [];

        for (let node = element; node;) {
            chain.push(node);
            node = node.parentElement ||
                node.getRootNode()?.host || null;
        }

        return chain;
    };

    const playerOrPost = node =>
        node.localName === 'shreddit-post' ||
        /^(?:shreddit-.*(?:player|video)|video-player)$/
            .test(node.localName || '');

    const relatesToVideo = (target, video) => {
        if (
            target === document.body ||
            target === document.documentElement
        ) {
            return false;
        }

        const videoChain = ancestors(video);

        if (videoChain.includes(target)) {
            return true;
        }

        return ancestors(target).some(node =>
            playerOrPost(node) && videoChain.includes(node)
        );
    };

    // Prevent Reddit detecting playing videos leaving the viewport.
    const NativeObserver = window.IntersectionObserver;

    if (NativeObserver) {
        window.IntersectionObserver = class extends NativeObserver {
            constructor(callback, options) {
                const previous = new WeakMap();

                super((entries, observer) => {
                    const kept = entries.filter(entry => {
                        const ratio = entry.intersectionRatio;
                        const before = previous.get(entry.target);

                        previous.set(entry.target, ratio);

                        if (
                            !onPostPage() ||
                            manualAction() ||
                            (
                                entry.isIntersecting &&
                                (
                                    ratio >= 1 ||
                                    (
                                        before !== undefined &&
                                        ratio >= before
                                    )
                                )
                            )
                        ) {
                            return true;
                        }

                        for (const video of activeVideos) {
                            if (
                                !video.isConnected ||
                                video.paused ||
                                video.ended
                            ) {
                                activeVideos.delete(video);
                                continue;
                            }

                            if (relatesToVideo(entry.target, video)) {
                                log(
                                    'Blocked viewport exit',
                                    entry.target.localName,
                                    ratio
                                );

                                return false;
                            }
                        }

                        return true;
                    });

                    if (kept.length) {
                        callback.call(observer, kept, observer);
                    }
                }, options);
            }
        };
    }

    // Track active videos.
    function track(video) {
        if (tracked.has(video)) return;

        const state = {
            playing: !video.paused && !video.ended,
            url: location.href,
            src: video.currentSrc,
            lastResume: -Infinity
        };

        tracked.set(video, state);

        if (state.playing) {
            activeVideos.add(video);
        }

        const markPlaying = () => {
            state.playing = true;
            activeVideos.add(video);
            state.url = location.href;
            state.src = video.currentSrc;
        };

        video.addEventListener('play', markPlaying);
        video.addEventListener('playing', markPlaying);

        video.addEventListener('ended', () => {
            state.playing = false;
            activeVideos.delete(video);
        });

        // Recover internal pauses during scrolling.
        video.addEventListener('pause', () => {
            const wasPlaying = state.playing;

            state.playing = false;
            activeVideos.delete(video);

            log('Video pause event', {
                manual: manualAction(),
                scrolling: recentScroll(),
                postPage: onPostPage(),
                ended: video.ended
            });

            if (
                !wasPlaying ||
                !video.paused ||
                video.ended ||
                !video.isConnected ||
                !onPostPage() ||
                !recentScroll() ||
                manualAction() ||
                state.url !== location.href ||
                state.src !== video.currentSrc ||
                performance.now() - state.lastResume < 1500
            ) {
                return;
            }

            state.lastResume = performance.now();

            log('Recovering internal pause');

            nativePlay.call(video)?.catch(error => {
                log('Recovery failed', error.name);
            });
        });
    }

    proto.play = function play() {
        if (this instanceof HTMLVideoElement) {
            track(this);
        }

        return nativePlay.call(this);
    };

    window.addEventListener('play', event => {
        if (event.target instanceof HTMLVideoElement) {
            track(event.target);
        }
    }, true);

    // Block automatic pauses.
    proto.pause = function pause() {
        if (
            this instanceof HTMLVideoElement &&
            this.isConnected &&
            !this.paused &&
            !this.ended
        ) {
            track(this);

            if (
                !manualAction() &&
                (realHidden?.call(document) || onPostPage())
            ) {
                log('Blocked automatic pause');
                return;
            }
        }

        return nativePause.call(this);
    };

    log('Version 1.3.0 active');
})();