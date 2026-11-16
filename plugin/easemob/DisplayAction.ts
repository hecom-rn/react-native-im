import { IMConstant } from 'react-native-im-easemob';
import { Model } from '../../standard';
import * as StandardMessage from '../message';

export default function () {
    const displayActions = [
        [[], StandardMessage.Display.GeneralBubble],
        [IMConstant.MessageType.text, StandardMessage.Display.TextBubble],
        [IMConstant.MessageType.image, StandardMessage.Display.ImageBubble],
        [IMConstant.MessageType.location, StandardMessage.Display.LocationBubble],
        [IMConstant.MessageType.video, StandardMessage.Display.VideoBubble],
        [IMConstant.MessageType.voice, StandardMessage.Display.VoiceBubble],
    ];
    displayActions.forEach(function ([messageType, handleFunc]) {
        Model.Action.Display.registerDefault(messageType, handleFunc);
    });
    // 气泡宽度分派登记（MessageBubble 按此给固定宽度）：
    // 图片/视频 = 固定长边；位置/文件 = 固定卡片宽
    Model.Action.registerMediaWidthType(IMConstant.MessageType.image);
    Model.Action.registerMediaWidthType(IMConstant.MessageType.video);
    Model.Action.registerCardWidthType(IMConstant.MessageType.location);
    Model.Action.registerCardWidthType(IMConstant.MessageType.file);
}