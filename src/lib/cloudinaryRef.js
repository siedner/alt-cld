// Cloudinary transformation reference data — powers the expert autocomplete
// in the bulk transform tool. Pure data, no React.
//
// Shapes:
//   param  → { code, name, desc, valueType, values?, syntax, example }
//   value  → { value, desc }        (enum members)
//   effect → { name, desc, syntax?, example? }   (syntax shown as signature help)
//
// This is a pragmatic subset of cloudinary.com/documentation/transformation_reference
// covering the commonly used image parameters; the validator treats unknown
// enum values as warnings (not errors) for that reason.

export const CROP_VALUES = [
  { value: 'fill', desc: 'Fill exact dimensions, may crop' },
  { value: 'fit', desc: 'Fit within dimensions, no crop' },
  { value: 'scale', desc: 'Resize ignoring aspect ratio (one dimension keeps it)' },
  { value: 'crop', desc: 'Extract region of given size' },
  { value: 'thumb', desc: 'Thumbnail with gravity-based crop' },
  { value: 'pad', desc: 'Fit and pad to exact dimensions' },
  { value: 'limit', desc: 'Like fit, but never upscale' },
  { value: 'lfill', desc: 'Like fill, but never upscale' },
  { value: 'lpad', desc: 'Like pad, but never upscale' },
  { value: 'mfit', desc: 'Like fit, but only upscale' },
  { value: 'mpad', desc: 'Like pad, but only upscale' },
  { value: 'fill_pad', desc: 'Fill with smart crop, pad if needed (needs g_auto)' },
  { value: 'auto', desc: 'Auto-crop to interesting region (best with g_auto)' },
  { value: 'auto_pad', desc: 'Auto crop, pad if needed (needs g_auto)' },
  { value: 'imagga_crop', desc: 'Imagga add-on smart crop' },
  { value: 'imagga_scale', desc: 'Imagga add-on smart scale' },
];

export const GRAVITY_VALUES = [
  { value: 'auto', desc: 'Smart focal-point detection' },
  { value: 'auto:subject', desc: 'Focus on the main subject' },
  { value: 'auto:classic', desc: 'Legacy auto algorithm' },
  { value: 'auto:face', desc: 'Auto, prioritizing faces' },
  { value: 'face', desc: 'Largest detected face' },
  { value: 'faces', desc: 'All detected faces' },
  { value: 'face:center', desc: 'Face, fall back to center' },
  { value: 'center', desc: 'Center of the image' },
  { value: 'north', desc: 'Top edge' },
  { value: 'south', desc: 'Bottom edge' },
  { value: 'east', desc: 'Right edge' },
  { value: 'west', desc: 'Left edge' },
  { value: 'north_east', desc: 'Top right' },
  { value: 'north_west', desc: 'Top left' },
  { value: 'south_east', desc: 'Bottom right' },
  { value: 'south_west', desc: 'Bottom left' },
  { value: 'xy_center', desc: 'Center on the x,y coordinates' },
  { value: 'ocr_text', desc: 'Detected text (OCR add-on)' },
  { value: 'custom', desc: 'Custom coordinates set on the asset' },
];

export const FORMAT_VALUES = [
  { value: 'auto', desc: 'Best format for the requesting browser' },
  { value: 'avif', desc: 'AVIF' },
  { value: 'webp', desc: 'WebP' },
  { value: 'jpg', desc: 'JPEG (no transparency)' },
  { value: 'png', desc: 'PNG (transparency)' },
  { value: 'gif', desc: 'GIF' },
  { value: 'svg', desc: 'SVG' },
  { value: 'heic', desc: 'HEIC' },
  { value: 'ico', desc: 'Favicon' },
  { value: 'pdf', desc: 'PDF' },
  { value: 'tiff', desc: 'TIFF' },
  { value: 'bmp', desc: 'BMP' },
  { value: 'jxl', desc: 'JPEG XL' },
];

export const QUALITY_VALUES = [
  { value: 'auto', desc: 'Automatic quality/size balance' },
  { value: 'auto:best', desc: 'Highest visual quality' },
  { value: 'auto:good', desc: 'Good quality (default auto)' },
  { value: 'auto:eco', desc: 'Smaller files, slight quality loss' },
  { value: 'auto:low', desc: 'Smallest files' },
  { value: '100', desc: 'Manual quality 1–100' },
];

export const FLAG_VALUES = [
  { value: 'attachment', desc: 'Force browser download' },
  { value: 'progressive', desc: 'Progressive JPEG' },
  { value: 'lossy', desc: 'Lossy PNG/GIF for smaller files' },
  { value: 'preserve_transparency', desc: 'Keep transparency' },
  { value: 'sanitize', desc: 'Strip scripts from SVG' },
  { value: 'immutable_cache', desc: 'Aggressive CDN caching' },
  { value: 'ignore_aspect_ratio', desc: 'Allow distortion with c_scale' },
  { value: 'keep_iptc', desc: 'Preserve IPTC metadata' },
  { value: 'keep_attribution', desc: 'Preserve attribution metadata' },
  { value: 'strip_profile', desc: 'Strip color profile' },
  { value: 'force_strip', desc: 'Strip all metadata' },
  { value: 'getinfo', desc: 'Return JSON info instead of image' },
  { value: 'layer_apply', desc: 'Close an overlay/underlay component' },
  { value: 'relative', desc: 'Overlay dimensions relative to base image' },
  { value: 'region_relative', desc: 'Overlay dimensions relative to region' },
  { value: 'no_overflow', desc: 'Never exceed original dimensions' },
  { value: 'animated', desc: 'Deliver as animated image' },
  { value: 'awebp', desc: 'Force animated WebP' },
  { value: 'png8', desc: '8-bit PNG palette' },
  { value: 'clip', desc: 'Clip with embedded path' },
  { value: 'tiled', desc: 'Tile the overlay across the image' },
  { value: 'cutter', desc: 'Use layer as a cutout mask' },
];

export const COLOR_SPACE_VALUES = [
  { value: 'srgb', desc: 'Convert to sRGB' },
  { value: 'tinysrgb', desc: 'Tiny sRGB profile' },
  { value: 'cmyk', desc: 'Convert to CMYK' },
  { value: 'no_cmyk', desc: 'Convert CMYK to RGB' },
  { value: 'keep_cmyk', desc: 'Keep CMYK unchanged' },
];

export const ANGLE_VALUES = [
  { value: '90', desc: 'Rotate 90° clockwise' },
  { value: '180', desc: 'Rotate 180°' },
  { value: '270', desc: 'Rotate 270°' },
  { value: 'hflip', desc: 'Flip horizontally' },
  { value: 'vflip', desc: 'Flip vertically' },
  { value: 'auto_right', desc: 'EXIF-based, then 90° right' },
  { value: 'auto_left', desc: 'EXIF-based, then 90° left' },
  { value: 'ignore', desc: 'Ignore EXIF orientation' },
];

export const BACKGROUND_VALUES = [
  { value: 'auto', desc: 'Blurred extension of the image' },
  { value: 'gen_fill', desc: 'AI-generated background extension (50 tx)' },
  { value: 'auto:predominant', desc: 'Predominant image color' },
  { value: 'auto:border', desc: 'Predominant border color' },
  { value: 'white', desc: 'Named color (any CSS name works)' },
  { value: 'black', desc: 'Named color' },
  { value: 'transparent', desc: 'Transparent background' },
  { value: 'rgb:', desc: 'Hex color, e.g. b_rgb:0044ff' },
];

// Named effects for e_. `syntax` doubles as signature help once the effect
// name is complete; effects without args omit it.
export const EFFECTS = [
  { name: 'grayscale', desc: 'Convert to grayscale' },
  { name: 'sepia', desc: 'Sepia tone', syntax: 'e_sepia[:strength 1-100]' },
  { name: 'blackwhite', desc: 'Pure black & white', syntax: 'e_blackwhite[:threshold 0-100]' },
  { name: 'blur', desc: 'Blur the image', syntax: 'e_blur[:strength 1-2000]', example: 'e_blur:800' },
  { name: 'blur_faces', desc: 'Blur detected faces', syntax: 'e_blur_faces[:strength]' },
  { name: 'blur_region', desc: 'Blur a region (with x,y,w,h)', syntax: 'e_blur_region[:strength]' },
  { name: 'pixelate', desc: 'Pixelate', syntax: 'e_pixelate[:cell size]' },
  { name: 'pixelate_faces', desc: 'Pixelate detected faces', syntax: 'e_pixelate_faces[:cell size]' },
  { name: 'sharpen', desc: 'Sharpen', syntax: 'e_sharpen[:strength 1-2000]' },
  { name: 'unsharp_mask', desc: 'Unsharp mask', syntax: 'e_unsharp_mask[:strength]' },
  { name: 'improve', desc: 'Auto-enhance colors/contrast', syntax: 'e_improve[:outdoor|indoor][:blend 0-100]' },
  { name: 'enhance', desc: 'AI image enhance' },
  { name: 'auto_brightness', desc: 'Auto brightness' },
  { name: 'auto_color', desc: 'Auto color balance' },
  { name: 'auto_contrast', desc: 'Auto contrast' },
  { name: 'brightness', desc: 'Adjust brightness', syntax: 'e_brightness:[-99..100]' },
  { name: 'contrast', desc: 'Adjust contrast', syntax: 'e_contrast:[-100..100]' },
  { name: 'saturation', desc: 'Adjust saturation', syntax: 'e_saturation:[-100..100]' },
  { name: 'gamma', desc: 'Gamma correction', syntax: 'e_gamma:[-50..150]' },
  { name: 'hue', desc: 'Rotate hue', syntax: 'e_hue:[-100..100]' },
  { name: 'vibrance', desc: 'Boost muted colors', syntax: 'e_vibrance:[-100..100]' },
  { name: 'tint', desc: 'Tint with color(s)', syntax: 'e_tint:[amount]:[color]', example: 'e_tint:40:red' },
  { name: 'colorize', desc: 'Colorize (pair with co_)', syntax: 'co_<color>,e_colorize:[0-100]' },
  { name: 'negate', desc: 'Invert colors' },
  { name: 'replace_color', desc: 'Replace a color', syntax: 'e_replace_color:<to>[:tolerance][:from]', example: 'e_replace_color:blue:50:red' },
  { name: 'vignette', desc: 'Vignette edges', syntax: 'e_vignette[:strength 0-100]' },
  { name: 'gradient_fade', desc: 'Fade into transparency', syntax: 'e_gradient_fade[:strength][,x_/y_ direction]' },
  { name: 'cartoonify', desc: 'Cartoon style', syntax: 'e_cartoonify[:line strength][:color reduction]' },
  { name: 'oil_paint', desc: 'Oil painting style', syntax: 'e_oil_paint[:strength 0-100]' },
  { name: 'art', desc: 'Artistic filter', syntax: 'e_art:<filter>', example: 'e_art:zorro' },
  { name: 'outline', desc: 'Outline transparent image', syntax: 'e_outline[:mode][:width][:blur]', example: 'e_outline:outer:10' },
  { name: 'shadow', desc: 'Drop shadow', syntax: 'e_shadow[:strength],x_,y_,co_<color>' },
  { name: 'dropshadow', desc: 'AI-generated natural shadow', syntax: 'e_dropshadow[:azimuth_N;elevation_N;spread_N]' },
  { name: 'trim', desc: 'Trim uniform borders', syntax: 'e_trim[:tolerance][:color]' },
  { name: 'make_transparent', desc: 'Make background color transparent', syntax: 'e_make_transparent[:tolerance 0-100]' },
  { name: 'bgremoval', desc: 'Legacy background removal', syntax: 'e_bgremoval[:screen][:color]' },
  { name: 'background_removal', desc: 'AI background removal (75 tx)', syntax: 'e_background_removal[:fineedges_y]' },
  { name: 'gen_remove', desc: 'AI remove object (50 tx)', syntax: 'e_gen_remove:prompt_(text)[;multiple_true]', example: 'e_gen_remove:prompt_(the dog)' },
  { name: 'gen_replace', desc: 'AI replace object (120 tx)', syntax: 'e_gen_replace:from_(a);to_(b)[;preserve-geometry_true]' },
  { name: 'gen_background_replace', desc: 'AI replace background (230 tx)', syntax: 'e_gen_background_replace[:prompt_(text)]' },
  { name: 'gen_recolor', desc: 'AI recolor object', syntax: 'e_gen_recolor:prompt_(obj);to-color_<color>' },
  { name: 'gen_restore', desc: 'AI restore/denoise (50 tx)' },
  { name: 'upscale', desc: 'AI upscale (100 tx)' },
  { name: 'red_eye', desc: 'Remove red eyes' },
  { name: 'adv_redeye', desc: 'Advanced red-eye removal (add-on)' },
  { name: 'ordered_dither', desc: 'Dither', syntax: 'e_ordered_dither:[0-18]' },
  { name: 'assist_colorblind', desc: 'Colorblind assistance overlay', syntax: 'e_assist_colorblind[:strength|xray]' },
  { name: 'simulate_colorblind', desc: 'Simulate color blindness', syntax: 'e_simulate_colorblind[:condition]' },
  { name: 'distort', desc: 'Distort to new corners / arc', syntax: 'e_distort:<x1:y1:...x4:y4 | arc:degrees>' },
  { name: 'shear', desc: 'Skew the image', syntax: 'e_shear:<x-degrees>:<y-degrees>' },
  { name: 'displace', desc: 'Displacement map (with overlay)', syntax: 'l_<map>/e_displace,fl_layer_apply' },
  { name: 'anti_removal', desc: 'Make overlay tamper-evident', syntax: 'e_anti_removal[:level]' },
  { name: 'multiply', desc: 'Multiply blend (in fl_layer_apply)' },
  { name: 'screen', desc: 'Screen blend (in fl_layer_apply)' },
  { name: 'overlay', desc: 'Overlay blend (in fl_layer_apply)' },
  { name: 'mask', desc: 'Use overlay as mask (in fl_layer_apply)' },
  { name: 'page', desc: 'Select page/frame', syntax: 'e_page:<n | n-m>' },
  { name: 'loop', desc: 'Loop animated image', syntax: 'e_loop[:count]' },
];

// Filter names for e_art:<filter> — completed as a nested value list.
export const ART_FILTERS = [
  'al_dente', 'athena', 'audrey', 'aurora', 'daguerre', 'eucalyptus', 'fes',
  'frost', 'hairspray', 'hokusai', 'incognito', 'linen', 'peacock', 'primavera',
  'quartz', 'red_rock', 'refresh', 'sizzle', 'sonnet', 'ukulele', 'zorro',
].map((value) => ({ value }));

export const PARAMS = [
  { code: 'c', name: 'crop', desc: 'Crop / resize mode', valueType: 'enum', values: CROP_VALUES, syntax: 'c_<mode>', example: 'c_fill' },
  { code: 'w', name: 'width', desc: 'Width: px (int), fraction of original (0–1), or auto/iw', valueType: 'number', syntax: 'w_<px | 0.0-1.0 | auto | iw>', example: 'w_800' },
  { code: 'h', name: 'height', desc: 'Height: px (int), fraction of original (0–1), or ih', valueType: 'number', syntax: 'h_<px | 0.0-1.0 | ih>', example: 'h_600' },
  { code: 'ar', name: 'aspect_ratio', desc: 'Aspect ratio constraint', valueType: 'string', syntax: 'ar_<w:h | decimal>', example: 'ar_16:9' },
  { code: 'g', name: 'gravity', desc: 'Focal point for crops & overlay placement', valueType: 'enum', values: GRAVITY_VALUES, syntax: 'g_<position>', example: 'g_auto' },
  { code: 'x', name: 'x', desc: 'Horizontal offset (px or 0–1 fraction)', valueType: 'number', syntax: 'x_<px | fraction>', example: 'x_20' },
  { code: 'y', name: 'y', desc: 'Vertical offset (px or 0–1 fraction)', valueType: 'number', syntax: 'y_<px | fraction>', example: 'y_20' },
  { code: 'z', name: 'zoom', desc: 'Zoom for face/custom crops', valueType: 'number', syntax: 'z_<decimal>', example: 'z_1.3' },
  { code: 'e', name: 'effect', desc: 'Effect or enhancement', valueType: 'effect', values: EFFECTS, syntax: 'e_<effect>[:args]', example: 'e_grayscale' },
  { code: 'f', name: 'format', desc: 'Delivery format', valueType: 'enum', values: FORMAT_VALUES, syntax: 'f_<format>', example: 'f_auto' },
  { code: 'q', name: 'quality', desc: 'Compression quality', valueType: 'enum', values: QUALITY_VALUES, syntax: 'q_<auto[:level] | 1-100>', example: 'q_auto' },
  { code: 'l', name: 'layer', desc: 'Overlay: public ID, text:, or fetch:', valueType: 'string', syntax: 'l_<public_id | text:Font_Size:Text | fetch:url>', example: 'l_logo' },
  { code: 'u', name: 'underlay', desc: 'Underlay behind transparent pixels', valueType: 'string', syntax: 'u_<public_id>', example: 'u_bg_texture' },
  { code: 'b', name: 'background', desc: 'Background for padding / transparency', valueType: 'enum', values: BACKGROUND_VALUES, syntax: 'b_<color | rgb:hex | auto | gen_fill>', example: 'b_white' },
  { code: 'bo', name: 'border', desc: 'Border around the image', valueType: 'string', syntax: 'bo_<width>px_solid_<color>', example: 'bo_5px_solid_black' },
  { code: 'co', name: 'color', desc: 'Color qualifier (for colorize, text, shadow, outline)', valueType: 'string', syntax: 'co_<color | rgb:hex>', example: 'co_rgb:0044ff' },
  { code: 'r', name: 'radius', desc: 'Corner rounding', valueType: 'string', syntax: 'r_<px | max | tl:tr:br:bl>', example: 'r_max' },
  { code: 'a', name: 'angle', desc: 'Rotate or flip', valueType: 'enum', values: ANGLE_VALUES, syntax: 'a_<degrees | hflip | vflip | auto_right>', example: 'a_90' },
  { code: 'o', name: 'opacity', desc: 'Opacity 0–100', valueType: 'number', syntax: 'o_<0-100>', example: 'o_60' },
  { code: 'dpr', name: 'dpr', desc: 'Device pixel ratio', valueType: 'string', syntax: 'dpr_<decimal | auto>', example: 'dpr_2.0' },
  { code: 'fl', name: 'flags', desc: 'Delivery / behavior flags', valueType: 'enum', values: FLAG_VALUES, syntax: 'fl_<flag>[.<flag>]', example: 'fl_progressive' },
  { code: 't', name: 'named transformation', desc: 'Apply a saved named transformation', valueType: 'string', syntax: 't_<name>', example: 't_media_lib_thumb' },
  { code: 'cs', name: 'color_space', desc: 'Color space conversion', valueType: 'enum', values: COLOR_SPACE_VALUES, syntax: 'cs_<space>', example: 'cs_srgb' },
  { code: 'd', name: 'default_image', desc: 'Fallback image if asset missing', valueType: 'string', syntax: 'd_<public_id.ext>', example: 'd_placeholder.png' },
  { code: 'dn', name: 'density', desc: 'DPI for vector rasterization', valueType: 'number', syntax: 'dn_<dpi>', example: 'dn_300' },
  { code: 'dl', name: 'delay', desc: 'Frame delay for animated output (ms)', valueType: 'number', syntax: 'dl_<ms>', example: 'dl_200' },
  { code: 'pg', name: 'page', desc: 'Page / frame selection', valueType: 'string', syntax: 'pg_<n | n-m>', example: 'pg_2' },
  { code: 'so', name: 'start_offset', desc: 'Frame time for video-derived image', valueType: 'number', syntax: 'so_<seconds>', example: 'so_5.0' },
  { code: 'bl', name: 'baseline transformation', desc: 'Cached named transformation (cost saver)', valueType: 'string', syntax: 'bl_<name>', example: 'bl_bg_removed' },
  { code: 'if', name: 'condition', desc: 'Conditional transformation', valueType: 'string', syntax: 'if_<condition> … /if_else/ … /if_end', example: 'if_w_gt_1000' },
];

export const PARAM_BY_CODE = Object.fromEntries(PARAMS.map((p) => [p.code, p]));
