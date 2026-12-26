(() => {
    'use strict';
    const T = window.APP.t;
    const $ = (id) => document.getElementById(id);

    const overlay = $('overlay'),
        formStep = $('step-form'),
        stateStep = $('step-state');
    const phoneEl = $('phone'),
        customerNameEl = $('customer-name'),
        customerEmailEl = $('customer-email'),
        payBtn = $('m-pay'),
        formErr = $('form-err');
    const POLL_MS = 10000,
        POLL_MAX_MS = 180000;

    /* ---------- instructional hero carousel ---------- */
    const heroStage = $('hero-stage');
    if (heroStage) {
        const slides = Array.from(heroStage.querySelectorAll('.hero-slide'));
        const videos = slides.map((slide) => slide.querySelector('video')).filter(Boolean);
        const dots = Array.from(heroStage.querySelectorAll('.hero-dot'));
        const controls = heroStage.querySelector('.hero-controls');
        const playButton = $('hero-play');
        const soundButton = $('hero-sound');
        const status = $('hero-status');
        const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
        const titles = [
            'Vifurushi vya intaneti kwa mitandao yote',
            'Jifunze kuchagua kifurushi kinachokufaa',
            'Angalia maelekezo ya kulipia kifurushi'
        ];
        let activeSlide = 0;
        let soundEnabled = false;
        let carouselPaused = false;
        let slideTimer = null;
        let pointerStartX = null;

        function updateCarouselControls() {
            controls.classList.toggle('is-paused', carouselPaused);
            controls.classList.toggle('is-sound-on', soundEnabled);
            playButton.setAttribute('aria-label', carouselPaused ? 'Endelea kucheza video' : 'Sitisha mzunguko wa video');
            playButton.title = carouselPaused ? 'Endelea kucheza video' : 'Sitisha mzunguko wa video';
            soundButton.setAttribute('aria-pressed', String(soundEnabled));
            soundButton.setAttribute('aria-label', soundEnabled ? 'Zima sauti' : 'Washa sauti');
            soundButton.title = soundEnabled ? 'Zima sauti' : 'Washa sauti';
        }

        function clearSlideTimer() {
            window.clearTimeout(slideTimer);
            slideTimer = null;
        }

        function moveToSlide(index, announce = true) {
            clearSlideTimer();
            activeSlide = (index + slides.length) % slides.length;

            slides.forEach((slide, slideIndex) => {
                const isActive = slideIndex === activeSlide;
                slide.hidden = !isActive;
                slide.classList.toggle('is-active', isActive);
                slide.setAttribute('aria-hidden', String(!isActive));
                const video = slide.querySelector('video');
                if (video) {
                    if (!isActive) {
                        video.pause();
                        video.currentTime = 0;
                    } else {
                        video.muted = !soundEnabled;
                        video.currentTime = 0;
                    }
                }
            });

            dots.forEach((dot, dotIndex) => {
                const isActive = dotIndex === activeSlide;
                dot.classList.toggle('is-active', isActive);
                dot.setAttribute('aria-pressed', String(isActive));
            });

            const activeVideo = slides[activeSlide].querySelector('video');
            heroStage.dataset.kind = slides[activeSlide].dataset.kind;
            if (announce) status.textContent = `Slide ${activeSlide + 1} kati ya ${slides.length}: ${titles[activeSlide]}`;

            if (carouselPaused || reducedMotion.matches) {
                updateCarouselControls();
                return;
            }

            if (activeVideo) {
                const playPromise = activeVideo.play();
                if (playPromise && typeof playPromise.catch === 'function') {
                    playPromise.catch(() => {
                        carouselPaused = true;
                        status.textContent = 'Gusa kitufe cha kucheza ili kuanza video.';
                        updateCarouselControls();
                    });
                }
            } else {
                slideTimer = window.setTimeout(() => moveToSlide(activeSlide + 1, false), 7000);
            }
            updateCarouselControls();
        }

        $('hero-previous').addEventListener('click', () => {
            carouselPaused = false;
            moveToSlide(activeSlide - 1);
        });
        $('hero-next').addEventListener('click', () => {
            carouselPaused = false;
            moveToSlide(activeSlide + 1);
        });
        dots.forEach((dot) => dot.addEventListener('click', () => {
            carouselPaused = false;
            moveToSlide(Number(dot.dataset.goTo));
        }));
        playButton.addEventListener('click', () => {
            carouselPaused = !carouselPaused;
            if (!carouselPaused) {
                moveToSlide(activeSlide, false);
            } else {
                clearSlideTimer();
                const activeVideo = slides[activeSlide].querySelector('video');
                if (activeVideo) activeVideo.pause();
                updateCarouselControls();
            }
        });
        soundButton.addEventListener('click', () => {
            soundEnabled = !soundEnabled;
            videos.forEach((video) => { video.muted = !soundEnabled; });
            if (soundEnabled) {
                const activeVideo = slides[activeSlide].querySelector('video');
                if (activeVideo && activeVideo.paused && !carouselPaused) activeVideo.play().catch(() => {});
            }
            updateCarouselControls();
        });
        videos.forEach((video) => {
            video.addEventListener('ended', () => {
                if (!carouselPaused && slides[activeSlide].contains(video)) moveToSlide(activeSlide + 1, false);
            });
            video.addEventListener('error', () => {
                if (!slides[activeSlide].contains(video)) return;
                status.textContent = 'Video haikuweza kupakiwa. Inajaribu slide inayofuata.';
                slideTimer = window.setTimeout(() => moveToSlide(activeSlide + 1, false), 2500);
            });
        });
        heroStage.addEventListener('pointerdown', (event) => {
            if (event.target.closest('button, a')) return;
            pointerStartX = event.clientX;
        });
        heroStage.addEventListener('pointerup', (event) => {
            if (pointerStartX === null) return;
            const distance = event.clientX - pointerStartX;
            pointerStartX = null;
            if (Math.abs(distance) < 45) return;
            carouselPaused = false;
            moveToSlide(activeSlide + (distance < 0 ? 1 : -1));
        });
        heroStage.addEventListener('pointercancel', () => { pointerStartX = null; });
        updateCarouselControls();
        moveToSlide(0, false);
    }

    let selected = null,
        operationId = null,
        pollTimer = null,
        pollStart = 0,
        currentRef = null;

    /* ---------- network tabs ---------- */
    document.querySelectorAll('.tab').forEach((tab) => {
        tab.addEventListener('click', () => {
            const network = tab.dataset.net;
            document.documentElement.dataset.network = network;
            document.querySelector('meta[name="theme-color"]').content = getComputedStyle(document.documentElement).getPropertyValue('--brand-deep').trim();
            document.querySelectorAll('.tab').forEach((t) => {
                const isSelected = t === tab;
                t.classList.toggle('on', isSelected);
                t.setAttribute('aria-selected', String(isSelected));
            });
            document.querySelectorAll('[data-panel]').forEach((p) => {
                p.hidden = p.dataset.panel !== network;
            });
        });
    });

    /* ---------- phone helpers ---------- */
    function normalize(v) {
        let d = v.replace(/\D+/g, '');
        if (d.startsWith('255')) d = d.slice(3);
        else if (d.startsWith('0')) d = d.slice(1);
        return /^[67]\d{8}$/.test(d) ? d : null;
    }

    /* ---------- modal ---------- */
    function openModal(btn) {
        selected = {
            id: btn.dataset.id,
            name: btn.dataset.net + ' ' + btn.dataset.data,
            price: btn.dataset.price
        };
        $('sum-name').textContent = selected.name;
        $('sum-price').textContent = selected.price;
        payBtn.textContent = T.pay_btn + ' ' + selected.price;
        payBtn.disabled = false;
        operationId = crypto.randomUUID();
        showForm();
        overlay.hidden = false;
        document.body.style.overflow = 'hidden';
        setTimeout(() => phoneEl.focus(), 60);
    }

    function closeModal() {
        stopPolling();
        overlay.hidden = true;
        document.body.style.overflow = '';
    }

    function showForm() {
        stateStep.hidden = true;
        formStep.hidden = false;
        formErr.hidden = true;
        payBtn.disabled = false;
        if (selected) payBtn.textContent = T.pay_btn + ' ' + selected.price;
    }

    function showState(kind, title, text, actions) {
        formStep.hidden = true;
        stateStep.hidden = false;
        const icon = $('state-icon');
        icon.className = 'state ' + kind;
        icon.innerHTML = kind === 'ok' ?
            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 13l4 4L19 7"/></svg>' :
            kind === 'bad' ?
            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>' :
            '';
        $('state-title').textContent = title;
        $('state-text').textContent = text;
        const box = $('state-actions');
        box.innerHTML = '';
        (actions || []).forEach(([label, cls, fn]) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = cls;
            b.textContent = label;
            b.addEventListener('click', fn);
            box.appendChild(b);
        });
    }

    function renderNetworkMenu(panel, networkKey, network) {
        panel.replaceChildren();
        panel.classList.add('network-menu');

        const poster = document.createElement('figure');
        poster.className = 'network-poster';
        const image = document.createElement('img');
        image.alt = network.alt;
        image.width = network.imageWidth;
        image.height = network.imageHeight;
        image.sizes = '(max-width: 1040px) calc(100vw - 32px), 1008px';
        image.srcset = network.imageSet;
        image.loading = networkKey === document.documentElement.dataset.network ? 'eager' : 'lazy';
        image.decoding = 'async';
        image.fetchPriority = networkKey === document.documentElement.dataset.network ? 'auto' : 'low';
        image.src = network.image;
        poster.appendChild(image);
        panel.appendChild(poster);

        const disclosure = document.createElement('details');
        disclosure.className = 'offer-disclosure';
        disclosure.open = true;
        const summary = document.createElement('summary');
        summary.textContent = 'Vifurushi vyote — gusa Nunua kulipia';
        disclosure.appendChild(summary);

        const groups = document.createElement('div');
        groups.className = 'offer-groups';
        network.groups.forEach((group) => {
            const section = document.createElement('section');
            section.className = 'offer-group';
            const heading = document.createElement('h3');
            heading.textContent = group.title;
            section.appendChild(heading);

            const offers = document.createElement('div');
            offers.className = 'offer-grid';
            group.packages.forEach((bundle) => {
                const card = document.createElement('article');
                card.className = 'offer-card';

                const details = document.createElement('div');
                details.className = 'offer-info';
                const label = document.createElement('strong');
                label.textContent = bundle.label;
                details.appendChild(label);
                if (bundle.duration) {
                    const duration = document.createElement('span');
                    duration.textContent = bundle.duration;
                    details.appendChild(duration);
                }

                const price = document.createElement('span');
                price.className = 'offer-price';
                price.textContent = `TSh ${bundle.price.toLocaleString('en-US')}`;

                const buy = document.createElement('button');
                buy.type = 'button';
                buy.className = 'buy offer-buy';
                buy.textContent = 'Nunua';
                buy.dataset.id = bundle.id;
                buy.dataset.netkey = networkKey;
                buy.dataset.net = network.name;
                buy.dataset.data = bundle.label + (bundle.duration ? ` · ${bundle.duration}` : '');
                buy.dataset.price = price.textContent;

                card.append(details, price, buy);
                offers.appendChild(card);
            });
            section.appendChild(offers);
            groups.appendChild(section);
        });
        disclosure.appendChild(groups);
        panel.appendChild(disclosure);
        panel.classList.add('menu-ready');
    }

    document.querySelectorAll('.grid[data-panel]').forEach((panel) => {
        const networkKey = panel.dataset.panel;
        const network = window.BUNDLE_CATALOG[networkKey];
        if (network) renderNetworkMenu(panel, networkKey, network);
        panel.addEventListener('click', (event) => {
            const button = event.target.closest('.buy');
            if (button && panel.contains(button)) openModal(button);
        });
    });
    $('m-x').addEventListener('click', closeModal);
    $('m-cancel').addEventListener('click', closeModal);
    overlay.addEventListener('click', (e) => {
        if (e.target === overlay) closeModal();
    });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && !overlay.hidden) closeModal();
    });

    /* ---------- submit: ask the server to send the STK push ---------- */
    formStep.addEventListener('submit', async (e) => {
        e.preventDefault();
        formErr.hidden = true;
        const customerName = customerNameEl.value.trim();
        const customerEmail = customerEmailEl.value.trim();
        if (customerName.length < 2 || customerName.length > 100) {
            formErr.textContent = 'Weka jina kamili lenye herufi 2 hadi 100.';
            formErr.hidden = false;
            customerNameEl.focus();
            return;
        }
        if (!customerEmailEl.validity.valid || customerEmail.length > 254) {
            formErr.textContent = 'Weka barua pepe sahihi.';
            formErr.hidden = false;
            customerEmailEl.focus();
            return;
        }
        const local = normalize(phoneEl.value);
        if (!local) {
            formErr.textContent = T.err_phone;
            formErr.hidden = false;
            phoneEl.focus();
            return;
        }
        if (!operationId) operationId = crypto.randomUUID();
        payBtn.disabled = true;
        const label = payBtn.textContent;
        payBtn.textContent = T.sending;

        try {
            const res = await fetch('/api/collect', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    package: selected.id,
                    operationId,
                    name: customerName,
                    email: customerEmail,
                    phone: '0' + local
                }),
                credentials: 'same-origin'
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.ok) {
                formErr.textContent = data.error || T.err_generic;
                formErr.hidden = false;
                if (data.debug) console.warn('Gateway debug', data.debug);
                if (data.allowRetry) operationId = crypto.randomUUID();
                payBtn.disabled = false;
                payBtn.textContent = label;
                return;
            }
            currentRef = data.reference;
            showState('wait', T.wait_title, T.wait_text.replace('%s', data.phone), [
                [T.close, 'ghost', closeModal]
            ]);
            startPolling();
        } catch (err) {
            formErr.textContent = T.err_network;
            formErr.hidden = false;
            payBtn.disabled = false;
            payBtn.textContent = label;
        }
    });

    /* ---------- poll payment status ---------- */
    function stopPolling() {
        if (pollTimer) {
            clearTimeout(pollTimer);
            pollTimer = null;
        }
    }

    function startPolling() {
        stopPolling();
        pollStart = Date.now();
        tick();
    }

    async function tick() {
        try {
            const res = await fetch('/api/status', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ reference: currentRef }),
                cache: 'no-store',
                credentials: 'same-origin'
            });
            const data = await res.json();
            if (data.status === 'completed') {
                showState('ok', T.ok_title, T.ok_text, [
                    [T.close, 'go', closeModal]
                ]);
                return;
            }
            if (data.status === 'failed') {
                showState('bad', T.fail_title, T.fail_text, [
                    [T.close, 'ghost', closeModal],
                    [T.retry, 'go', () => {
                        operationId = crypto.randomUUID();
                        showForm();
                    }],
                ]);
                return;
            }
        } catch (e) { /* transient network error: keep polling */ }

        if (Date.now() - pollStart > POLL_MAX_MS) {
            showState('wait', T.wait_title, T.timeout_text, [
                [T.close, 'ghost', closeModal],
                [T.check_again, 'go', () => {
                    showState('wait', T.wait_title, '', [
                        [T.close, 'ghost', closeModal]
                    ]);
                    startPolling();
                }],
            ]);
            return;
        }
        pollTimer = setTimeout(tick, POLL_MS);
    }
})();
