/** Birimler: metre, saniye, kilogram. Kale çizgisi z = 0, saha +z yönünde, +x vurana göre sağ. */
export const BALL_R = 0.1098; // çevre 69 cm
export const BALL_M = 0.43;
export const GRAVITY = 9.81;
export const AIR = (0.5 * 1.2 * Math.PI * BALL_R * BALL_R) / BALL_M;

export const GOAL_W = 7.32;
export const GOAL_H = 2.44;
export const GOAL_D = 2.0;
export const POST_R = 0.06;
export const POST_X = GOAL_W / 2 + POST_R;
export const BAR_Y = GOAL_H + POST_R;
/** Topun tamamı bu düzlemi geçince gol olur. */
export const GOAL_PLANE = -2 * POST_R - BALL_R;

export const WALL_DIST = 9.15;
export const BOX_W = 40.32;
export const BOX_D = 16.5;
export const PITCH_W = 68;
export const PITCH_L = 105;

export const STEP = 1 / 480;
/** Kayıt sıklığı: her 4 adımda bir (120 Hz) */
export const RECORD_EVERY = 4;
export const RECORD_DT = STEP * RECORD_EVERY;
