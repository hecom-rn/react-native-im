// 语音播放动画帧序列：原 senderVoicePlaying/receiverVoicePlaying GIF 拆出的 3 帧。
// 鸿蒙 RNOH 的 ArkUI Image 对 GIF 帧动画不可靠（png⇄gif 切换、remount 均不重启循环），
// 动画改由 RN 层轮播驱动：帧延时 400ms 与原 GIF 帧延时一致。
export const PLAYING_FRAME_COUNT = 3;
export const PLAYING_FRAME_INTERVAL_MS = 400;

export const PLAYING_IMAGES = {
    sender: [
        require('./image/senderVoicePlaying_0.png'),
        require('./image/senderVoicePlaying_1.png'),
        require('./image/senderVoicePlaying_2.png'),
    ],
    receiver: [
        require('./image/receiverVoicePlaying_0.png'),
        require('./image/receiverVoicePlaying_1.png'),
        require('./image/receiverVoicePlaying_2.png'),
    ],
};

export function playingImageFor(isSender: boolean, frame: number) {
    const list = isSender ? PLAYING_IMAGES.sender : PLAYING_IMAGES.receiver;
    return list[frame % PLAYING_FRAME_COUNT];
}
