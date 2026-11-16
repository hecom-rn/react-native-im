import React, { RefObject } from 'react';
import {Dimensions, EmitterSubscription, ImageSourcePropType, PixelRatio, TouchableWithoutFeedback, View, Platform } from 'react-native';
import ImageCapInset from 'react-native-image-capinsets-next';
import * as Model from '../model';
import {Action, Component} from '../typings';
import delegate from '../delegate';
import { QuoteMsgBubble } from '../../plugin/message/display';
import { CARD_WIDTH, MEDIA_LONG_SIDE, textMaxWidth } from './bubbleSizes';
import { isCardWidthType, isMediaWidthType } from '../model/action';

export interface Props extends Component.MessageBubbleProps {
    leftBubble: ImageSourcePropType;
    rightBubble: ImageSourcePropType;
}

export interface State {
    enableBubble: boolean;
}

export default class extends React.PureComponent<Props, State> {
    static defaultProps = {
        leftBubble: require('./image/message_bubble_left.png'),
        rightBubble: require('./image/message_bubble_right.png'),
    };

    protected readonly paddingHorizontal = 5;
    protected bubble: RefObject<View> = React.createRef();
    protected innerView: Action.Display.Result | null = null;
    protected dimensionsSubscription: EmitterSubscription | null = null;

    state: State = {
        enableBubble: false,
    };

    componentDidMount() {
        // 折叠屏展开/收起等窗口尺寸变化时刷新气泡宽度（本组件为 PureComponent，
        // 尺寸变化不改变 props，必须自行订阅触发重渲染，render 内再重读窗口尺寸）
        this.dimensionsSubscription = Dimensions.addEventListener('change', this._onWindowDimensionsChange);
    }

    componentWillUnmount() {
        this.dimensionsSubscription?.remove();
        this.dimensionsSubscription = null;
    }

    protected _onWindowDimensionsChange = () => {
        this.forceUpdate();
    };

    // 气泡宽度按消息类型分派（宽度规则详见 bubbleSizes.ts）：
    // 图片/视频 = 固定长边；位置/文件/资料卡片等 = 固定卡片宽；文本/语音 = 比例上限 + 封顶
    protected _bubbleMaxWidth(): number {
        const messageType = this.props.message.type;
        if (isMediaWidthType(messageType)) {
            return MEDIA_LONG_SIDE;
        }
        if (isCardWidthType(messageType)) {
            return CARD_WIDTH;
        }
        return textMaxWidth();
    }

    render() {
        const {isSender, touchable, leftBubble, rightBubble, message} = this.props;
        const bubbleImage = isSender ? rightBubble : leftBubble;
        const maxWidth = this._bubbleMaxWidth();
        const paddingLeft = isSender ? 0 : this.paddingHorizontal;
        const paddingRight = isSender ? this.paddingHorizontal : 0;
        const innerMaxWidth = maxWidth - paddingLeft - paddingRight;
        const ratio = PixelRatio.get();
        const rootAlignItems = isSender?'flex-end':'flex-start';
        return (
            <View style={{ flexDirection: 'column',alignItems: rootAlignItems}}>
                <TouchableWithoutFeedback
                    disabled={touchable}
                    onPress={this._onPress.bind(this)}
                    onLongPress={this._onLongPress.bind(this)}
                >
                    <View ref={this.bubble} style={{ flexDirection: 'row' }}>
                        {this.state.enableBubble ? (
                            <View>
                                <ImageCapInset
                                    capInsets={Platform.select({
                                        ios: { top: 28, left: 13, bottom: 10, right: 13 },
                                        default: { top: 84 / ratio, left: 39 / ratio, bottom: 30 / ratio, right: 39 / ratio }
                                    })}
                                    resizeMode='stretch'
                                    source={bubbleImage}
                                    style={{ maxWidth, paddingLeft, paddingRight }}
                                >
                                    {this._renderMessage(innerMaxWidth)}
                                </ImageCapInset>
                            </View>

                        ) : (
                                <View style={{ maxWidth, paddingLeft, paddingRight }}>
                                    {this._renderMessage(innerMaxWidth)}
                                </View>
                            )}
                        {!isSender && this._renderRedFlag()}
                    </View>
                </TouchableWithoutFeedback>
                <QuoteMsgBubble
                    message={message}
                    maxWidth={maxWidth}
                    paddingLeft={paddingLeft}
                    paddingRight={paddingRight}
                    innerMaxWidth={innerMaxWidth}
                />
            </View>
        );
    }

    protected _renderRedFlag() {
        if (this.props.message.data.shouldRead) {
            return (
                <View style={{
                    backgroundColor: 'red',
                    width: 5,
                    height: 5,
                    borderRadius: 10,
                    marginLeft: 5,
                    alignSelf: 'center',
                }}/>
            )
        } else {
            return null;
        }
    }

    protected _renderMessage(maxWidth: number) {
        const {message, isSender, messages} = this.props;
        const state = {
            imId: this.props.imId,
            chatType: this.props.chatType,
            message: message,
            isSender: isSender,
        };
        const params = {
            ref: (ref: Action.Display.Result | null) => {
                this.innerView = ref;
            },
            message, messages, isSender, maxWidth, style: {},
            enableBubble: this._enableBubble.bind(this),
        };
        const displayView = Model.Action.Display.get(
            message.type,
            state,
            undefined,
        );
        return React.createElement(displayView, params);
    }

    protected _enableBubble(status: boolean) {
        this.setState({enableBubble: status});
    }

    protected _onPress() {
        const {message, message: {messageId, type}} = this.props;
        //语音消息删除未读标志
        if (type == 5 && messageId) {
            let ext = {shouldRead: false};
            delegate.im.conversation.updateMessageExt(messageId, ext);
        }
        message.data.shouldRead = false;
        this.forceUpdate();
        if (this.innerView && this.innerView.onPress) {
            this.innerView.onPress();
        }
    }

    protected _onLongPress() {
        const {message, isSender, onShowMenu} = this.props;
        if (!!this.bubble.current) {
            const param = {
                ref: this.bubble,
                isSender: isSender,
                message: message,
            };
            onShowMenu(param);
        }
    }
}
