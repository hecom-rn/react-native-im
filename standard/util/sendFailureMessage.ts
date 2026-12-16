import { t } from '@hecom/basecore/util/i18n';

/**
 * 发送失败的提示文案：优先展示调用方附带的用户可读提示（err.userMessage，如发送守卫的
 * 「沟通正在连接，请稍后重试」），其余失败用通用失败文案——底层报错多为原生英文，不直接暴露给用户。
 */
export default function sendFailureMessage(err: any): string {
    return err?.userMessage || t('i18n_im_578a923254eb0314');
}
