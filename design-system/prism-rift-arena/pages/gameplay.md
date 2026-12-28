# Prism Rift — gameplay override
This page is the authoritative gameplay-specific override of the generated MASTER.md. The UI/UX Pro Max research outputs under research/ are retained verbatim except trailing whitespace normalization. The generated dashboard/grid and green-felt recommendations are not appropriate for this immersive game view.

## Visual system
- Original environment: faceted crystalline arena, indigo stone, warm gold active-turn highlights, and cool spectral directional energy. One continuous space, no poker table or dashboard hand panel.
- Palette: ink #130c29, surface #201436, text #faf7ff, muted #d9cce9, active gold #ffdc80, neutral energy #87ceff, line #a893d1. Active card hue is driven by game state. Preserve card color, symbol and text together rather than using color alone.
- Existing app typefaces for controls; italic heavy display lettering for the compact game wordmark only. Use readable labels, tabular numbers, clear turn status.
- Spacing is based on 4/8px increments; fluid card widths and seat positioning respond to the viewport. HUD controls use at least 44px hit targets, 9px corner radii, high-contrast focus outlines and solid dark backing.
- Scene composition: far and side opponents, center private draw stack and public discard stack, foreground own hand. Player portraits are assigned by stable public seat index. Opponent cards are always backs; actual counts remain visible.
- Portrait-specific backdrop and seating on small screens; dense hands scroll horizontally within their own accessible region, not the page. Short landscape can vertically scroll rather than clip.
- Direction and action animations are short, meaningful, driven by server events. Reduced motion disables scene travel, impact and decorative continuous animation. No auto fullscreen interruption; explicit fullscreen remains.
- The arena is intentionally dark in both app theme settings to keep artwork coherent. The existing room/lobby and application functionality remain unchanged.
