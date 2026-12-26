(() => {
  const byId = id => document.getElementById(id);
  const sections = [...document.querySelectorAll('.step[data-pose]')];
  const dots = [...document.querySelectorAll('.meter i')];
  const guide = document.querySelector('.guide');
  const header = document.querySelector('.xc-bar, header.bar');
  const pose = byId('pose');
  const poseFolder = new URL('.', pose.src);
  let mobile = false;
  let offset = 0;
  let active = -1;
  let frame = 0;

  function updateGuide() {
    frame = 0;
    const line = mobile ? offset + 24 : Math.max(offset + 32, window.innerHeight * .36);
    let index = 0;
    for (const [i, section] of sections.entries()) {
      if (section.getBoundingClientRect().top > line) break;
      index = i;
    }
    if (window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2) {
      index = sections.length - 1;
    }
    if (index === active) return;
    active = index;
    const { pose: nextPose, talk } = sections[index].dataset;
    const src = new URL('lucky-' + nextPose + '.webp?v=b1', poseFolder).href;
    if (pose.src !== src) pose.src = src;
    byId('talk').textContent = talk;
    byId('count').textContent = 'ขั้นที่ ' + (index + 1) + ' จาก ' + sections.length;
    dots.forEach((dot, i) => dot.classList.toggle('on', i <= index));
  }

  function scheduleGuide() {
    if (!frame) frame = requestAnimationFrame(updateGuide);
  }

  function measureGuide() {
    mobile = matchMedia('(max-width: 759px)').matches;
    const navHeight = header.offsetHeight;
    const guideHeight = mobile && getComputedStyle(guide).position === 'sticky' ? guide.offsetHeight : 0;
    offset = navHeight + guideHeight + 10;
    document.documentElement.style.setProperty('--guide-nav', navHeight + 'px');
    document.documentElement.style.setProperty('--guide-offset', offset + 'px');
    scheduleGuide();
  }

  const resize = new ResizeObserver(measureGuide);
  resize.observe(header);
  resize.observe(guide);
  window.addEventListener('resize', measureGuide);
  window.addEventListener('scroll', scheduleGuide, { passive: true });
  measureGuide();
  if (sections.some(section => '#' + section.id === location.hash)) {
    document.getElementById(location.hash.slice(1)).scrollIntoView();
  }

  // Buttons with data-status belong to /xvisor/site.js (the start and update prompts on the home page).
  for (const button of document.querySelectorAll('[data-copy]:not([data-status])')) {
    const prompt = byId(button.dataset.copy);
    if (!prompt) continue;
    const feedback = button.nextElementSibling;
    let resetFeedback;
    button.addEventListener('click', async () => {
      clearTimeout(resetFeedback);
      feedback.textContent = '';
      try {
        await navigator.clipboard.writeText(prompt.textContent.trim());
        feedback.textContent = 'คัดลอกแล้วครับ นำไปวางในแชตลัคกี้ได้เลย';
        resetFeedback = setTimeout(() => { feedback.textContent = ''; }, 5000);
      } catch {
        const preview = prompt.closest('details');
        if (preview) preview.open = true;
        prompt.focus();
        const selection = window.getSelection();
        const range = document.createRange();
        range.selectNodeContents(prompt);
        selection.removeAllRanges();
        selection.addRange(range);
        feedback.textContent = 'ลัคกี้เลือกข้อความไว้ให้แล้ว กดคัดลอกจากข้อความได้เลยครับ';
      }
    });
  }
})();
