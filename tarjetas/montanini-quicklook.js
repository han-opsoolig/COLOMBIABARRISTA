const panel = document.querySelector('[data-montanini-quicklook]');
const link = panel?.querySelector('a[rel="ar"]');
if (link?.relList?.supports('ar')) panel.hidden = false;
