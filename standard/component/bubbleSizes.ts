import { Dimensions } from 'react-native';

// 消息气泡宽度规则（对齐微信：文本气泡上限约屏宽 70%，图片以 3:1 为裁切阈值）。
// 图片/卡片类全部为固定值，不随屏幕宽度缩放，避免折叠屏展开态消息占满全屏；
// 屏幕展开/收起后由 MessageBubble 监听 Dimensions 变化刷新比例类宽度。

// 图片/视频长边：等比展示时长边的固定值
export const MEDIA_LONG_SIDE = 240;
// 宽高比超过该阈值（如 ≥3:1 的长截屏）不再等比缩小，固定为阈值比例尺寸裁切展示，
// 保证长图/宽图内容可辨认（宽或高的下限 = MEDIA_LONG_SIDE / MEDIA_CROP_RATIO = 80）
export const MEDIA_CROP_RATIO = 3;
// 文件/位置/资料/会议卡片固定宽
export const CARD_WIDTH = 260;
// 文本/语音气泡宽度上限：窄屏按屏宽 70% 自然收窄，宽屏（折叠屏展开态）封顶 480
export function textMaxWidth(): number {
    return Math.min(Dimensions.get('window').width * 0.7, 480);
}
