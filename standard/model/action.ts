import * as Specials from 'specials';
import { Action } from '../typings';

export const Display = Specials.getInstance<
    Action.Display.State,
    Action.Display.Params,
    Action.Display.Result
>();

export const Parse = Specials.getInstance<
    Action.Parse.State,
    Action.Parse.Params,
    Action.Parse.Result
>();

export const Send = Specials.getInstance<
    Action.Send.State,
    Action.Send.Params,
    Action.Send.Result
>();

export const Abstract = Specials.getInstance<
    Action.Abstract.State,
    Action.Abstract.Params,
    Action.Abstract.Result
>();

export const MoreBoard = Specials.getInstance<
    Action.MoreBoard.State,
    Action.MoreBoard.Params,
    Action.MoreBoard.Result
>();

// 气泡宽度类别登记：MessageBubble 按消息类型分派固定宽度时查询。
// 标准类型（位置/文件=卡片宽，图片/视频=媒体宽）在 easemob plugin 注册处登记，
// 自定义消息类型（资料卡片/视频会议等）由宿主工程注册 Display 组件时顺带登记。
const cardWidthTypes = new Set<number>();
const mediaWidthTypes = new Set<number>();

export function registerCardWidthType(messageType: number): void {
    cardWidthTypes.add(messageType);
}

export function registerMediaWidthType(messageType: number): void {
    mediaWidthTypes.add(messageType);
}

export function isCardWidthType(messageType: number): boolean {
    return cardWidthTypes.has(messageType);
}

export function isMediaWidthType(messageType: number): boolean {
    return mediaWidthTypes.has(messageType);
}