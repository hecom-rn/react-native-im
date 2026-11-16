import React from 'react';
import {Image, ImageURISource, Platform, StyleSheet, View, Dimensions} from 'react-native';
import RNFS from 'react-native-fs';
import {IMConstant} from 'react-native-im-easemob'
import {showPhotoBrowserPage} from 'react-native-photo-browse';
import {Typings} from '../../../standard';
import {MEDIA_CROP_RATIO, MEDIA_LONG_SIDE} from '../../../standard/component/bubbleSizes';

// 方向校验结果按缩略图 uri 缓存：FlatList 复用组件时不重复解码实测
const measuredSizeCache: {[uri: string]: {width: number; height: number}} = {};

export type Props = Typings.Action.Display.Params<Typings.Message.ImageBody>;

export interface State {
    source: ImageURISource | null;
}

export default class extends React.PureComponent<Props, State> {
    constructor(props: Props) {
        super(props);
        const {message: {data}} = props;
        const {localPath, thumbnailLocalPath, remotePath, thumbnailRemotePath, size} = data;
        let source = null;
        if (thumbnailLocalPath || localPath) {
            if (Platform.OS === 'android') {
                let path = thumbnailLocalPath || localPath || '';
                if (!path.startsWith('file') && !path.startsWith('content')) {
                    path = 'file://' + path;
                }
                source = {uri: path};
            } else {
                // empty
            }
        } else {
            source = {uri: thumbnailRemotePath || remotePath};
        }

        this.state = {
            source: source,
            size: size && size.width && size.height ? size : undefined
        };
    }

    componentDidMount() {
        const {message: {data: {localPath, thumbnailLocalPath, size}}} = this.props;
        if (!this.state.source) {
            RNFS.readFile((thumbnailLocalPath || localPath) as string, 'base64')
                .then((content: string) => {
                    this.setState({
                        source: {uri: 'data:image/png;base64,' + content}
                    });
                });
        } else if (!this.state.size) {
            Image.getSize(this.state.source.uri, (width, height) => this.setState({size: {width, height}}));
        } else {
            this._verifySizeOrientation();
        }
    }

    // 历史消息的 size 元数据可能宽高颠倒（发送方 ImagePicker 对部分带 EXIF 旋转的
    // 照片返回的方向与文件像素不符），表现为横向图片按竖向占位。挂载后用缩略图
    // 实测一次方向，不符时以实测为准；缩略图已进图片缓存，实测近乎免费。
    protected _verifySizeOrientation() {
        const uri = this.state.source && this.state.source.uri;
        const {size} = this.state;
        if (!uri || !size || size.width === size.height) {
            return;
        }
        const cached = measuredSizeCache[uri];
        if (cached) {
            this._applyMeasuredSize(cached);
            return;
        }
        Image.getSize(
            uri,
            (width, height) => {
                measuredSizeCache[uri] = {width, height};
                this._applyMeasuredSize({width, height});
            },
            () => {}
        );
    }

    protected _applyMeasuredSize(measured: {width: number; height: number}) {
        const {size} = this.state;
        const metaLandscape = size.width > size.height;
        const realLandscape = measured.width > measured.height;
        if (metaLandscape !== realLandscape) {
            this.setState({size: measured});
        }
    }

    render() {
        const {style} = this.props;
        return this.state.source ? (
            <View style={[styles.view, style]}>
                {this._renderImage(this._computeImageStyle())}
            </View>
        ) : null;
    }

    // 展示尺寸：长边固定 MEDIA_LONG_SIDE 等比缩放；宽高比超过 MEDIA_CROP_RATIO 的
    // 长图/宽图不再等比缩小（会缩成不可辨认的细条），固定为阈值比例尺寸裁切展示
    protected _computeImageStyle(): {width: number; height: number; crop: boolean} {
        const {size} = this.state;
        const imgWidth = size && size.width || MEDIA_LONG_SIDE;
        const imgHeight = size && size.height || MEDIA_LONG_SIDE;
        const ratio = imgWidth / imgHeight;
        if (ratio >= MEDIA_CROP_RATIO) {
            return {width: MEDIA_LONG_SIDE, height: MEDIA_LONG_SIDE / MEDIA_CROP_RATIO, crop: true};
        }
        if (ratio <= 1 / MEDIA_CROP_RATIO) {
            return {width: MEDIA_LONG_SIDE / MEDIA_CROP_RATIO, height: MEDIA_LONG_SIDE, crop: true};
        }
        return ratio >= 1
            ? {width: MEDIA_LONG_SIDE, height: MEDIA_LONG_SIDE / ratio, crop: false}
            : {width: MEDIA_LONG_SIDE * ratio, height: MEDIA_LONG_SIDE, crop: false};
    }

    // 宿主工程可覆盖本方法替换图片组件（如带缩略图降级的封装）
    protected _renderImage(style: {width: number; height: number; crop: boolean}) {
        return (
            <Image
                key={this.state.source}
                resizeMode={style.crop ? 'cover' : 'contain'}
                source={this.state.source}
                style={[styles.image, {width: style.width, height: style.height}]}
                onError={this.onError}
            />
        );
    }

    onError = () => this.setState({source: require('./image/load_error.png')})

    public onPress() {
        const {message: {data: {remotePath, localPath}, messageId}, messages = []} = this.props;
        const scale = Dimensions.get('window').scale;
        const windowWidth = Math.floor(scale * Dimensions.get('window').width);
        const windowHeight = Math.floor(scale * Dimensions.get('window').height);
        console.log(windowHeight, "   ", windowWidth);

        if (!remotePath && !localPath) {
            return;
         }
         const images = messages.filter(({type, data: {remotePath: remoteP, localPath: localP}}) => {
             return type === IMConstant.MessageType.image &&
             ((remoteP && remoteP.length > 0) || (localP && localP.length > 0))
         }).reverse();
         const currentIndex = images.findIndex(image => image.messageId === messageId);
         let imgarr = images.length === 0 ? [remotePath] : images.map(({data: {remotePath, localPath}}) => remotePath ? remotePath : localPath);
         showPhotoBrowserPage({
             currentIndex: currentIndex < 0 ? 0 : currentIndex,
             images: imgarr,
             canSave: true,
             renderIndicator: () => null,
         });
    }
}

const styles = StyleSheet.create({
    view: {
        backgroundColor: 'transparent',
    },
    image: {
        borderRadius: 5,
    },
});
