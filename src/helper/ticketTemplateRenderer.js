const fs = require('fs');
const path = require('path');
const { getStickerSvg } = require('./ticketStickers');

function resolveLocalUploadUrl(url) {
    if (!url || typeof url !== 'string') return '';
    const trimmed = url.trim();
    if (trimmed.startsWith('data:')) return trimmed;

    let relUpload = null;
    const match = trimmed.match(/(?:^|https?:\/\/[^/]+)\/(uploads\/[^\s?#]+)/i);
    if (match) {
        relUpload = match[1];
    } else if (/^uploads\//i.test(trimmed)) {
        relUpload = trimmed;
    }

    if (relUpload) {
        const safeRel = path.normalize(relUpload).replace(/^(\.\.[/\\])+/, '');
        const absPath = path.resolve(process.cwd(), safeRel);
        const uploadsRoot = path.resolve(process.cwd(), 'uploads');
        if (absPath.startsWith(uploadsRoot) && fs.existsSync(absPath)) {
            const ext = path.extname(absPath).toLowerCase();
            const mime =
                ext === '.png' ? 'image/png' :
                ext === '.webp' ? 'image/webp' :
                ext === '.svg' ? 'image/svg+xml' :
                ext === '.gif' ? 'image/gif' : 'image/jpeg';
            return `data:${mime};base64,${fs.readFileSync(absPath).toString('base64')}`;
        }
    }
    return trimmed;
}

function escapeHtml(val) {
    if (val === null || val === undefined) return '';
    return String(val)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function hexToRgba(hex, alpha = 0.45) {
    const clean = String(hex || '#09090b').replace('#', '').trim();
    if (clean.length === 3) {
        const r = parseInt(clean[0] + clean[0], 16);
        const g = parseInt(clean[1] + clean[1], 16);
        const b = parseInt(clean[2] + clean[2], 16);
        if (!Number.isNaN(r)) return `rgba(${r},${g},${b},${alpha})`;
    }
    if (clean.length === 6) {
        const r = parseInt(clean.slice(0, 2), 16);
        const g = parseInt(clean.slice(2, 4), 16);
        const b = parseInt(clean.slice(4, 6), 16);
        if (!Number.isNaN(r)) return `rgba(${r},${g},${b},${alpha})`;
    }
    return `rgba(9,9,11,${alpha})`;
}

function resolveElementValue(el, data) {
    if (el.type === 'text') return el.text || '';
    const map = {
        eventTitle: data.eventTitle || 'Live Event Pass',
        attendeeName: data.attendeeName || 'Guest Attendee',
        ticketId: data.ticketId || 'EVT-2026-SAMPLE',
        dateText: data.dateText || '25 Dec 2026',
        timeText: data.timeText || '07:00 PM – 10:30 PM',
        venueText: data.venueText || 'Grand Arena, Mumbai',
        tierName: data.passLabel || data.tierName || 'GENERAL ENTRY',
        gate: data.gate || 'Main Gate',
        priceText: data.priceText || '₹999',
        siteName: data.siteName || 'Eventify'
    };
    const raw = map[el.fieldKey] !== undefined ? map[el.fieldKey] : (el.text || '');
    return el.labelPrefix ? `${el.labelPrefix}${raw}` : raw;
}

function getEffectiveTicketLayout(templateDoc) {
    const width = Math.max(280, Number(templateDoc?.canvasWidth) || 820);
    const rawHeight = Math.max(200, Number(templateDoc?.canvasHeight) || 340);
    const rawElements = Array.isArray(templateDoc?.elements) ? templateDoc.elements : [];
    const posterEl = rawElements.find((e) => e.type === 'image');
    const isPosterHidden = Boolean(posterEl && posterEl.hidden);
    const posterHeight = posterEl ? Number(posterEl.height || 0) : 0;
    const collapseOffset = isPosterHidden ? posterHeight : 0;
    const height = isPosterHidden ? Math.max(200, rawHeight - collapseOffset) : rawHeight;

    const elements = rawElements
        .filter((el) => {
            if (el.hidden) return false;
            if (isPosterHidden && el.type === 'sticker') {
                const centerY = Number(el.y || 0) + Number(el.height || 40) / 2;
                if (centerY < posterHeight - 6) return false;
            }
            return true;
        })
        .map((el) => {
            if (!isPosterHidden) return el;
            return { ...el, y: Math.max(0, Number(el.y || 0) - collapseOffset) };
        });

    return {
        width,
        height,
        hasPosterSlot: Boolean(posterEl),
        isPosterHidden,
        posterHeight,
        bottomTop: isPosterHidden ? 0 : posterHeight,
        elements
    };
}

function renderPerforationHtml(templateDoc, width, height, effectiveElements = null) {
    if (templateDoc?.showPerforation === false) return '';
    const borderCol = escapeHtml(templateDoc?.borderColor || '#a855f7');
    const els = effectiveElements || templateDoc?.elements || [];
    const divider = els.find((e) => e.type === 'divider');
    if (divider) {
        const isVertical = Number(divider.width || 0) < Number(divider.height || 0);
        if (isVertical) {
            const notchX = Number(divider.x || 558) - 11;
            return `
              <div style="position:absolute;left:${notchX}px;top:-12px;width:22px;height:22px;border-radius:999px;background:#ffffff;border:2px solid ${borderCol};z-index:20;"></div>
              <div style="position:absolute;left:${notchX}px;bottom:-12px;width:22px;height:22px;border-radius:999px;background:#ffffff;border:2px solid ${borderCol};z-index:20;"></div>
            `;
        }
        const notchY = Number(divider.y || Math.round(height * 0.4)) - 11;
        return `
          <div style="position:absolute;left:-12px;top:${notchY}px;width:22px;height:22px;border-radius:999px;background:#ffffff;border:2px solid ${borderCol};z-index:20;"></div>
          <div style="position:absolute;right:-12px;top:${notchY}px;width:22px;height:22px;border-radius:999px;background:#ffffff;border:2px solid ${borderCol};z-index:20;"></div>
        `;
    }

    if (width >= height) {
        const notchX = Math.round(width * 0.68) - 11;
        return `
          <div style="position:absolute;left:${notchX}px;top:-12px;width:22px;height:22px;border-radius:999px;background:#ffffff;border:2px solid ${borderCol};z-index:20;"></div>
          <div style="position:absolute;left:${notchX}px;bottom:-12px;width:22px;height:22px;border-radius:999px;background:#ffffff;border:2px solid ${borderCol};z-index:20;"></div>
        `;
    }
    const notchY = Math.round(height * 0.42) - 11;
    return `
      <div style="position:absolute;left:-12px;top:${notchY}px;width:22px;height:22px;border-radius:999px;background:#ffffff;border:2px solid ${borderCol};z-index:20;"></div>
      <div style="position:absolute;right:-12px;top:${notchY}px;width:22px;height:22px;border-radius:999px;background:#ffffff;border:2px solid ${borderCol};z-index:20;"></div>
    `;
}

function renderTemplateHtml(templateDoc, data = {}) {
    const layout = getEffectiveTicketLayout(templateDoc);
    const { width, height, hasPosterSlot, isPosterHidden, bottomTop } = layout;

    // Fallback for legacy raw HTML templates with {{tokens}}
    if ((!templateDoc?.elements || templateDoc.elements.length === 0) && templateDoc?.html) {
        let legacy = templateDoc.html;
        const replacements = {
            eventTitle: escapeHtml(data.eventTitle),
            attendeeName: escapeHtml(data.attendeeName),
            ticketId: escapeHtml(data.ticketId),
            dateText: escapeHtml(data.dateText),
            timeText: escapeHtml(data.timeText),
            venueText: escapeHtml(data.venueText),
            tierName: escapeHtml(data.passLabel || data.tierName),
            qrCode: data.qrCode || '',
            siteName: escapeHtml(data.siteName || 'Eventify')
        };
        Object.entries(replacements).forEach(([k, v]) => {
            legacy = legacy.replace(new RegExp(`{{\\s*${k}\\s*}}`, 'g'), v);
        });
        return { html: legacy, width, height };
    }

    const resolvedBgImage = resolveLocalUploadUrl(templateDoc.backgroundImageUrl);
    const resolvedBottomBgImage = resolveLocalUploadUrl(templateDoc.bottomBackgroundImageUrl);
    const resolvedLogoUrl = resolveLocalUploadUrl(data.logoUrl);

    const bgStyle =
        !hasPosterSlot && templateDoc.backgroundType === 'image' && resolvedBgImage
            ? `background-image: url('${escapeHtml(resolvedBgImage)}'); background-size: cover; background-position: center; background-color: ${escapeHtml(templateDoc.backgroundColor || '#111827')};`
            : templateDoc.backgroundType === 'solid'
                ? `background: ${escapeHtml(templateDoc.backgroundColor || '#111827')};`
                : `background: ${escapeHtml(templateDoc.backgroundGradient || templateDoc.backgroundColor || '#111827')};`;

    const borderCss = `${Number(templateDoc.borderWidth ?? 2)}px solid ${escapeHtml(templateDoc.borderColor || '#a855f7')}`;
    const radiusPx = Number(templateDoc.borderRadius ?? 20);

    const overlayAlpha = Math.max(0, Math.min(0.92, Number(templateDoc.backgroundOverlayOpacity ?? 0.48)));
    const overlayHtml =
        !hasPosterSlot && templateDoc.backgroundType === 'image' && resolvedBgImage && overlayAlpha > 0
            ? `<div style="position:absolute;inset:0;background:linear-gradient(135deg, ${hexToRgba(templateDoc.backgroundOverlayColor || '#09090b', overlayAlpha)} 0%, ${hexToRgba(templateDoc.backgroundOverlayColor || '#09090b', Math.min(0.95, overlayAlpha + 0.16))} 100%);z-index:0;"></div>`
            : '';

    const bottomAlpha = Math.max(0.1, Math.min(0.94, Number(templateDoc.bottomOverlayOpacity ?? 0.72)));
    const bottomBgHtml = resolvedBottomBgImage
        ? `<div style="position:absolute;left:0;right:0;top:${bottomTop}px;bottom:0;overflow:hidden;z-index:0;pointer-events:none;">
            <img src="${escapeHtml(resolvedBottomBgImage)}" alt="Bottom Backdrop" style="width:100%;height:100%;object-fit:cover;display:block;" />
            <div style="position:absolute;inset:0;background:linear-gradient(160deg, ${hexToRgba(templateDoc.backgroundColor || '#09090b', bottomAlpha)} 0%, ${hexToRgba(templateDoc.backgroundColor || '#09090b', Math.min(0.96, bottomAlpha + 0.14))} 100%);"></div>
           </div>`
        : '';

    const accentGlowHtml =
        templateDoc.accentGlow !== false
            ? `<div style="position:absolute;right:-60px;bottom:-60px;width:280px;height:280px;border-radius:999px;background:radial-gradient(circle, ${hexToRgba(templateDoc.borderColor || '#a855f7', 0.2)} 0%, transparent 70%);z-index:0;pointer-events:none;"></div>`
            : '';

    const perforationHtml = renderPerforationHtml(templateDoc, width, height, layout.elements);

    const elements = [...layout.elements]
        .sort((a, b) => (a.zIndex || 1) - (b.zIndex || 1));

    const nodesHtml = elements.map((el) => {
        const basePos = `position:absolute;left:${Number(el.x || 0)}px;top:${Number(el.y || 0)}px;width:${Number(el.width || 100)}px;height:${Number(el.height || 30)}px;z-index:${Number(el.zIndex || 1)};opacity:${el.opacity ?? 1};`;

        if (el.type === 'image') {
            const imgSrc = resolveLocalUploadUrl(el.imageUrl || templateDoc.backgroundImageUrl || '');
            const bottomColor = escapeHtml(templateDoc.backgroundColor || '#0b0718');
            const photoDim = Math.max(0, Math.min(0.75, Number(templateDoc.backgroundOverlayOpacity ?? 0.08)));
            return `<div style="${basePos}overflow:hidden;border-radius:${Number(el.borderRadius || 0)}px;background:linear-gradient(135deg, ${bottomColor} 0%, ${hexToRgba(templateDoc.borderColor || '#a855f7', 0.35)} 100%);">
                ${imgSrc ? `<img src="${escapeHtml(imgSrc)}" alt="Event Poster" style="width:100%;height:100%;object-fit:cover;display:block;" />` : ''}
                ${photoDim > 0 ? `<div style="position:absolute;inset:0;background:rgba(0,0,0,${photoDim});"></div>` : ''}
                <div style="position:absolute;left:0;right:0;bottom:0;height:36px;background:linear-gradient(to bottom, transparent, ${bottomColor});"></div>
            </div>`;
        }

        if (el.type === 'sticker') {
            return `<div style="${basePos}display:flex;align-items:center;justify-content:center;pointer-events:none;">${getStickerSvg(el.stickerKey)}</div>`;
        }

        if (el.type === 'shape') {
            return `<div style="${basePos}background:${escapeHtml(el.backgroundColor || 'rgba(255,255,255,0.1)')};border:${Number(el.borderWidth || 0)}px solid ${escapeHtml(el.borderColor || 'transparent')};border-radius:${Number(el.borderRadius || 0)}px;"></div>`;
        }

        if (el.type === 'divider') {
            const isVertical = Number(el.width || 0) < Number(el.height || 0);
            const borderSide = isVertical ? 'border-left' : 'border-top';
            return `<div style="${basePos}${borderSide}:${Number(el.borderWidth || 2)}px dashed ${escapeHtml(el.borderColor || 'rgba(255,255,255,0.35)')};"></div>`;
        }

        if (el.type === 'qr') {
            const pad = 8;
            return `<div style="${basePos}background:${escapeHtml(el.backgroundColor || '#ffffff')};border:${Number(el.borderWidth || 0)}px solid ${escapeHtml(el.borderColor || 'transparent')};border-radius:${Number(el.borderRadius ?? 12)}px;padding:${pad}px;display:flex;align-items:center;justify-content:center;box-shadow:0 8px 24px rgba(0,0,0,0.32);">
                <img src="${data.qrCode || ''}" alt="QR Code" style="width:100%;height:100%;object-fit:contain;display:block;" />
            </div>`;
        }

        if (el.type === 'logo') {
            const justify = el.textAlign === 'center' ? 'center' : el.textAlign === 'right' ? 'flex-end' : 'flex-start';
            if (resolvedLogoUrl) {
                return `<div style="${basePos}display:flex;align-items:center;justify-content:${justify};">
                    <img src="${escapeHtml(resolvedLogoUrl)}" alt="${escapeHtml(data.siteName || 'Logo')}" style="max-width:100%;max-height:100%;object-fit:contain;" />
                </div>`;
            }
            return `<div style="${basePos}display:flex;align-items:center;justify-content:${justify};font-weight:800;font-size:15px;letter-spacing:0.6px;color:${escapeHtml(el.color || '#ffffff')};">${escapeHtml(data.siteName || 'Eventify')}</div>`;
        }

        const value = escapeHtml(resolveElementValue(el, data));
        const justify = el.textAlign === 'center' ? 'center' : el.textAlign === 'right' ? 'flex-end' : 'flex-start';
        const isMultiLine = Number(el.fontSize || 15) <= 13 && Number(el.height || 30) >= 34 && el.textAlign !== 'center';
        const alignItems = isMultiLine ? 'flex-start' : 'center';

        return `<div style="${basePos}display:flex;align-items:${alignItems};justify-content:${justify};text-align:${escapeHtml(el.textAlign || 'left')};font-size:${Number(el.fontSize || 15)}px;font-weight:${escapeHtml(el.fontWeight || '600')};font-family:${el.fontFamily || "'Segoe UI', Arial, sans-serif"};letter-spacing:${Number(el.letterSpacing || 0)}px;color:${escapeHtml(el.color || '#ffffff')};background:${escapeHtml(el.backgroundColor || 'transparent')};border:${Number(el.borderWidth || 0)}px solid ${escapeHtml(el.borderColor || 'transparent')};border-radius:${Number(el.borderRadius || 0)}px;text-transform:${escapeHtml(el.textTransform || 'none')};padding:0 ${el.backgroundColor && el.backgroundColor !== 'transparent' ? '12px' : '0'};line-height:1.25;overflow:hidden;">
            <span style="width:100%;word-break:break-word;">${value}</span>
        </div>`;
    }).join('');

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: ${width + 20}px;
    background: #ffffff;
    padding: 10px;
    font-family: 'Segoe UI', Arial, sans-serif;
  }
  .ticket-card {
    position: relative;
    width: ${width}px;
    height: ${height}px;
    border-radius: ${radiusPx}px;
    border: ${borderCss};
    overflow: hidden;
    ${bgStyle}
  }
</style>
</head>
<body>
  <div id="ticket-card" class="ticket-card">
    ${overlayHtml}
    ${bottomBgHtml}
    ${accentGlowHtml}
    ${nodesHtml}
    ${perforationHtml}
  </div>
</body>
</html>`;

    return { html, width, height };
}

module.exports = {
    renderTemplateHtml,
    escapeHtml
};
