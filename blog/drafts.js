// A post with no date is a draft. It shows on previews, never on hyphi.art.
if (!/(^|\.)hyphi\.art$/.test(location.hostname)) document.documentElement.classList.add('show-drafts');
