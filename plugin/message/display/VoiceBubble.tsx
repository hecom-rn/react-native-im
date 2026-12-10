import React from 'react';
import { ActivityIndicator, Image, InteractionManager, Platform, StyleSheet, View, Text } from 'react-native';
import { Typings } from '../../../standard';
import Listener from '@hecom/listener';
import AudioRecorderPlayer from 'react-native-audio-recorder-player';
import RNFS from 'react-native-fs';
import Toast from 'react-native-root-toast';
import {PLAYING_FRAME_COUNT, PLAYING_FRAME_INTERVAL_MS, playingImageFor} from './VoicePlayingFrames';

const voiceListenerKey = 'react-native-im_VoiceBubble_voice_listener_key'
const voiceHttpHeaders = {
    'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64; rv:12.0) Gecko/20100101 Firefox/21.0',
};

// 播放入参需按平台适配原生模块的路径解析规则：
// iOS（react-native-audio-recorder-player）只认 http(s)/file:// 链接，或「Caches 目录下的相对文件名」；
// 直接传绝对路径会被再次拼接 Caches 前缀，生成一个并不存在的文件地址，
// AVPlayer 拿不到媒体 → 播放无声，且 startPlayer 正常 resolve，界面不会有任何报错。
// 故 iOS 传 file:// 绝对路径（走 URL(string:) 分支），Android 保持裸绝对路径（MediaPlayer.setDataSource 需要裸路径）。
function toPlayerPath(path: string): string {
    if (Platform.OS !== 'ios') return path;
    if (path.indexOf('file://') === 0 || path.indexOf('http') === 0) return path;
    // 相对文件名：原生会按 Caches 目录解析，保持原样即可
    if (path.indexOf('/') !== 0) return path;
    // encodeURI 防止路径中出现空格等非法字符导致原生 URL(string:) 返回 nil
    return 'file://' + encodeURI(path);
}

function localPathOf(message: Typings.Message.General): string | undefined {
    return message.data.localPath;
}

function remotePathOf(message: Typings.Message.General): string | undefined {
    return message.data.remotePath;
}

// 预下载的全局并发限制：会话打开时列表内语音组件集中挂载，
// 限流排队避免与消息列表数据加载争抢网络与原生线程，拖慢首屏展示
const prefetchQueue: Array<() => void> = [];
let prefetchActive = 0;
const MAX_PREFETCH_PARALLEL = 2;

function schedulePrefetch(task: () => Promise<void>): Promise<void> {
    return new Promise((resolve, reject) => {
        const run = () => {
            prefetchActive += 1;
            task().then(resolve, reject).finally(() => {
                prefetchActive -= 1;
                const next = prefetchQueue.shift();
                if (next) next();
            });
        };
        if (prefetchActive < MAX_PREFETCH_PARALLEL) {
            run();
        } else {
            prefetchQueue.push(run);
        }
    });
}

export type Props = Typings.Action.Display.Params<Typings.Message.VoiceBody>;

export interface State {
    isPlaying: boolean;
    isDownloading: boolean;
    playingFrame: number;
}

export default class extends React.PureComponent<Props, State> {
    protected audioRecorderPlayer?: AudioRecorderPlayer;

    state: State = {
        isPlaying: false,
        isDownloading: false,
        playingFrame: 0,
    };
    voiceListener: any;
    // 每次动作递增，用于丢弃下载期间被打断（互斥/停止/卸载）的过期回调
    actionSeq: number = 0;
    // 播放帧轮播定时器（鸿蒙 GIF 动画兜底，见 PLAYING_IMAGES 注释）
    protected _frameTimer?: ReturnType<typeof setInterval>;

    constructor(props: Props) {
        super(props);
        this.audioRecorderPlayer = new AudioRecorderPlayer();
        this.voiceListener = Listener.register(voiceListenerKey, ()=>{
            this.actionSeq += 1;
            this.audioRecorderPlayer?.stopPlayer?.();
            this.setState({isPlaying: false, isDownloading: false});
            this.stopPlayingAnimation();
        });
    }

    componentDidMount() {
        this.props.enableBubble(true);
        // 进入页面、拉取历史消息、收到新消息都表现为组件挂载：静默预下载一次，
        // 全程无任何 UI；失败静默，等用户点击时再提示
        this._prefetch();
    }

    componentDidUpdate(prevProps: Props) {
        // 列表复用组件时 message 会变，状态与缓存记录须按消息重置并重新预下载
        if (prevProps.message.messageId !== this.props.message.messageId) {
            this.actionSeq += 1;
            this.cachedPath = '';
            this.cachedMessageId = '';
            this.setState({isPlaying: false, isDownloading: false});
            this.stopPlayingAnimation();
            this._prefetch();
        }
    }

    componentWillUnmount() {
        Listener.unregister(voiceListenerKey, this.voiceListener);
        this.actionSeq += 1;
        this.audioRecorderPlayer?.stopPlayer?.();
        this.stopPlayingAnimation();
    }

    // 播放帧轮播：推进 playingFrame 并在帧序列长度上循环
    stepPlayingFrame() {
        this.setState((prev: State) => ({playingFrame: (prev.playingFrame + 1) % PLAYING_FRAME_COUNT}));
    }

    // 启动帧轮播定时器；重复调用先清旧定时器，避免叠加步进
    startPlayingAnimation() {
        this.stopFrameTimer();
        this._frameTimer = setInterval(() => this.stepPlayingFrame(), PLAYING_FRAME_INTERVAL_MS);
    }

    // 完整停止播放动画：结束播放态、复位首帧并清定时器（幂等，可安全重复调用）
    stopPlayingAnimation() {
        this.stopFrameTimer();
        this.setState({isPlaying: false, playingFrame: 0});
    }

    protected stopFrameTimer() {
        if (this._frameTimer) {
            clearInterval(this._frameTimer);
            this._frameTimer = undefined;
        }
    }

    render() {
        const {isSender} = this.props;
        let content;
        if (this.state.isDownloading) {
            content = <ActivityIndicator style={styles.image} size={'small'} color={'#999999'} />;
        } else {
            // 鸿蒙 RNOH 的 ArkUI Image 对 GIF 帧动画不可靠（source 切换/remount 均不重启循环），
            // 动画改由 RN 层驱动：GIF 拆帧为静态 png，播放中按 playingFrame 轮播（400ms/帧，与原 GIF 帧延时一致）
            const staticImage = isSender ? require('./image/senderVoice.png') : require('./image/receiverVoice.png');
            const image = this.state.isPlaying ? playingImageFor(isSender, this.state.playingFrame) : staticImage;
            content = (
                <Image
                    style={styles.image}
                    source={image}
                    resizeMode={'contain'}
                />
            );
        }
        return (
            <View style={[styles.container]}>
                {isSender && this._renderTimeLabel(false)}
                {content}
                {!isSender && this._renderTimeLabel(true)}
            </View>
        );
    }

    public onPress() {
        if (this.state.isDownloading) {
            // 下载很快，进行中忽略点击
            return;
        }
        if (this.state.isPlaying) {
            this.actionSeq += 1;
            this.audioRecorderPlayer?.stopPlayer();
            this.setState({isPlaying: false});
            this.stopPlayingAnimation();
            return;
        }
        Listener.trigger(voiceListenerKey);
        const seq = ++this.actionSeq;
        const {message} = this.props;
        const duration = message.data.duration;
        // 预加载已完成：直接展示播放动画，全程无 loading
        const cached = this.cachedMessageId === message.messageId ? this.cachedPath : '';
        if (cached) {
            this.setState({isPlaying: true});
            this.startPlayingAnimation();
            this._play(cached, seq, duration, true);
            return;
        }
        // 预加载未完成：先显示 loading，下载完成后自动播放；手动点击失败需有提示
        this.setState({isDownloading: true, isPlaying: false});
        this._startDownloadIfNeed()
            .then((path) => {
                if (seq !== this.actionSeq) return;
                this.setState({isDownloading: false, isPlaying: true});
                this.startPlayingAnimation();
                this._play(path, seq, duration);
            })
            .catch((e) => {
                if (seq !== this.actionSeq) return;
                this.setState({isDownloading: false, isPlaying: false});
                this.stopPlayingAnimation();
                Toast.show('语音下载失败，请稍后重试');
            });
    }

    // canRetry：缓存路径播放失败时（缓存文件可能已被系统清理），重置缓存状态后
    // 自动重新下载再播一次；重新下载的文件播放仍失败则按文件损坏提示，不再重试
    protected async _play(path: string, seq: number, duration: number, canRetry: boolean = false) {
        try {
            const isRemote = path.indexOf('http') === 0;
            // AVPlayer 对不存在的本地文件不报错，startPlayer 正常 resolve 而播放无声，
            // 上面的 canRetry 重试只覆盖 reject 场景盖不到它；播前校验存在性，
            // 失效时抛出走 catch 的重新下载流程（发送方刚发的语音即此场景：
            // 预下载拿到的录音临时文件在发送完成后已被删除）
            if (!isRemote && !(await RNFS.exists(path))) {
                throw new Error(`voice file missing: ${path}`);
            }
            await this.audioRecorderPlayer?.startPlayer(toPlayerPath(path), isRemote ? voiceHttpHeaders : undefined);
        } catch (e) {
            if (seq !== this.actionSeq) return;
            this.audioRecorderPlayer?.stopPlayer?.();
            RNFS.unlink(path).catch(() => {});
            this.setState({isPlaying: false});
            this.stopPlayingAnimation();
            if (canRetry) {
                this.cachedPath = '';
                this.cachedMessageId = '';
                this.downloadPromise = null;
                this.setState({isDownloading: true});
                try {
                    const newPath = await this._startDownloadIfNeed();
                    if (seq !== this.actionSeq) return;
                    this.setState({isDownloading: false, isPlaying: true});
                    this.startPlayingAnimation();
                    return this._play(newPath, seq, duration, false);
                } catch (e2) {
                    if (seq !== this.actionSeq) return;
                    this.setState({isDownloading: false, isPlaying: false});
                    this.stopPlayingAnimation();
                    Toast.show('语音下载失败，请稍后重试');
                    console.warn('voice retry failed:', e2 && e2.message);
                    return;
                }
            }
            Toast.show('语音播放失败，文件可能已损坏');
            console.warn('voice play failed:', e && e.message);
            return;
        }
        if (seq !== this.actionSeq) return;
        const wait = duration > 1000 ? duration : 0;
        setTimeout(() => {
            if (seq !== this.actionSeq) return;
            this.setState({isPlaying: false});
            this.stopPlayingAnimation();
        }, wait);
    }

    // 静默预下载：等交互空闲后排入全局队列限流执行，避免打开会话时与消息列表加载争抢资源；
    // 点击触发的下载不经过队列（_startDownloadIfNeed 直接执行），天然优先于预下载
    protected _prefetch() {
        InteractionManager.runAfterInteractions(() => {
            schedulePrefetch(() =>
                this._startDownloadIfNeed().catch((e) => {
                    console.warn('voice prefetch failed:', e && e.message);
                })
            );
        });
    }

    // 挂载预下载与点击播放共用：同一条消息进行中则复用同一 promise，失败后允许下次重新触发；
    // 已就绪的缓存路径记录在 cachedPath，点击时无需再显示 loading
    protected downloadPromise: Promise<string> | null = null;
    protected downloadMessageId: string = '';
    protected cachedPath: string = '';
    protected cachedMessageId: string = '';

    protected _startDownloadIfNeed(): Promise<string> {
        const {message} = this.props;
        if (this.cachedMessageId === message.messageId && this.cachedPath) {
            return Promise.resolve(this.cachedPath);
        }
        if (!this.downloadPromise || this.downloadMessageId !== message.messageId) {
            this.downloadMessageId = message.messageId;
            const promise = this._resolveVoiceFile(localPathOf(message), remotePathOf(message))
                .then((path) => {
                    this.cachedPath = path;
                    this.cachedMessageId = message.messageId;
                    return path;
                })
                .catch((e) => {
                    if (this.downloadPromise && this.downloadMessageId === message.messageId) {
                        this.downloadPromise = null;
                    }
                    throw e;
                });
            this.downloadPromise = promise;
        }
        return this.downloadPromise;
    }

    // 远程语音直接流播时，弱网下 prepare 会长时间阻塞且失败无提示；
    // 统一先落到本地缓存（按 messageId 命中缓存 / localPath / 下载 remotePath）再播放。
    protected async _resolveVoiceFile(localPath?: string, remotePath?: string): Promise<string> {
        const {message} = this.props;
        const cacheFile = `${RNFS.CachesDirectoryPath}/imVoice_${message.messageId}.m4a`;
        if (await RNFS.exists(cacheFile)) {
            return cacheFile;
        }
        // iOS 录音与播放都按相对名解析到 Caches 目录，Android 是绝对路径
        const localFile = !localPath
            ? ''
            : localPath.indexOf('/') >= 0
                ? localPath
                : `${RNFS.CachesDirectoryPath}/${localPath}`;
        if (localFile && (await RNFS.exists(localFile))) {
            return localFile;
        }
        if (!remotePath) {
            throw new Error('voice file not found');
        }
        const tempFile = `${cacheFile}.downloading`;
        let result;
        try {
            result = await RNFS.downloadFile({
                fromUrl: remotePath,
                toFile: tempFile,
                headers: voiceHttpHeaders,
            }).promise;
        } catch (e) {
            RNFS.unlink(tempFile).catch(() => {});
            throw e;
        }
        const stat = await RNFS.stat(tempFile);
        if (result.statusCode !== 200 || !stat.size) {
            RNFS.unlink(tempFile).catch(() => {});
            throw new Error(`voice download failed: ${result.statusCode}`);
        }
        await RNFS.moveFile(tempFile, cacheFile);
        return cacheFile;
    }

    _renderTimeLabel(isLeft: boolean) {
        const time = Math.floor(this.props.message.data.duration / 1000);
        // margin 触顶值必须为时长文本（约 35pt）与图标、四向固定间距（约 55pt）留位：
        // 触顶到 maxWidth 会把文本和图标推出气泡边界，长语音（>1 分钟）时
        // iOS 气泡渲染成空白、Android 气泡布局塌陷（icon 挤到头像下方）
        const margin = Math.min(this.props.maxWidth - 110, time * 3) + 10;
        const style = isLeft ? {
            marginRight: margin,
            marginLeft: 10,
        } : {
            marginLeft: margin,
            marginRight: 10,
        };
        return (
            <Text style={[styles.time, style]}>
                {time + "\""}
            </Text>
        );
    }
}

const styles = StyleSheet.create({
    container: {
        flexDirection: 'row',
        flex: 1,
        alignItems: 'center',
        marginLeft: 10,
        marginRight: 10,
        marginBottom: 12,
        marginTop: 12,
    },
    image: {
        width: 20,
        height: 20
    },
    time: {
        color: '#333333',
        backgroundColor: 'transparent',
    },
});
