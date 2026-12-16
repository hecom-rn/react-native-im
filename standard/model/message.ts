import { t } from '@hecom/basecore/util/i18n';
import Listener from '@hecom/listener';
import * as Action from './action';
import { Message, Conversation, Event } from '../typings';
import { guid } from '../util';
import delegate from '../delegate';

export const name = 'im-message';

export async function sendMultiMessage(
    imId: string,
    chatType: Conversation.ChatType,
    messages: Array<Message.General> = []
): Promise<void> {
    messages.forEach((message) => {
        sendMessage(imId, chatType, message, {}, false);
    });
}

export async function sendMessage(
    imId: string,
    chatType: Conversation.ChatType,
    message: Message.General,
    ext: object = {},
    isSystem: boolean = false
): Promise<void> {
    ext = { ...ext, innerId: message.innerId, from: message.from };
    const sendEventName = [Event.Base, Event.SendMessage, imId];
    if (!delegate.model.Conversation.getOne(imId, false)) {
        await delegate.model.Conversation.loadItem(imId, chatType);
    }
    await delegate.model.Conversation.updateMessage(imId, message);
    // 事件发送之前，先触发通知，加入详情列表中，发送后再更新状态
    !isSystem && Listener.trigger(sendEventName, message);
    const promise = Action.Send.get(
        message.type,
        { imId, chatType, message, ext },
        { imId, chatType, message, ext }
    );
    if (!promise) {
        throw new Error(t('i18n_im_ae2493cbdfcdc366'));
    }
    const newOriginMessage = await promise.catch(async (err) => {
        // SDK 发送失败：把本地消息置为失败回写并通知列表（气泡展示失败标记、可点击重发），
        // 否则消息永远停在「发送中」，用户以为已经发出去了；原始错误继续向上抛出
        await markSendFailed(sendEventName, imId, message, isSystem);
        throw err;
    });
    const newMessage = newOriginMessage
        ? Action.Parse.get([], newOriginMessage, newOriginMessage)
        : message;
    Listener.trigger(sendEventName, newMessage);
    await delegate.model.Conversation.updateMessage(imId, newMessage);
}

/** 消息置为 Failed 回写会话并通知列表；回写异常只记日志，不影响通知列表，也不顶替原始的发送错误 */
async function markSendFailed(
    sendEventName: string[],
    imId: string,
    message: Message.General,
    isSystem: boolean
) {
    const failedMessage: Message.General = { ...message, status: Message.Status.Failed };
    try {
        await delegate.model.Conversation.updateMessage(imId, failedMessage);
    } catch (err) {
        console.warn('[im-message] 发送失败状态回写异常', err);
    }
    !isSystem && Listener.trigger(sendEventName, failedMessage);
}

export async function insertSystemMessage(
    imId: string,
    chatType: Conversation.ChatType,
    text: string,
    localTime: number,
    timestamp: number,
    innerId?: string
): Promise<void> {
    const systemMessage: Message.General = {
        conversationId: imId,
        innerId: innerId || guid(),
        status: Message.Status.Succeed,
        type: delegate.config.messageType.text,
        from: delegate.user.getMine().userId,
        to: imId,
        localTime: localTime,
        timestamp: timestamp,
        data: {
            text: text,
            isSystem: true,
        },
    };
    await sendMessage(imId, chatType, systemMessage, {}, true);
}
