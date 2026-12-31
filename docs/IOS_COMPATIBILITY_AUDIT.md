# Folia iOS 兼容性审计与验收

基线为 zhumuzhumuzhumu/folia-IOS 的 main，提交 a928d99a。远端只见 main。近期 403e6686、e887a9f4 已处理后台激活和 WebKit 中断，d2c36c9a 调整酷狗代理。本次保留现有播放架构。目录中 android、electron 各自维护平台实现，src 和 shared 为共用代码，ios/App 为原生项目，dev、test 与 .github/workflows 提供构建及测试工具。

## 修改前发现与分批处理

| 级别 | 现象与原因 | 处理及主要路径 | 验证边界 |
|---|---|---|---|
| 构建风险 | App.xcodeproj 使用内置 workspace，CapApp-SPM 与工程均为 iOS 15，Swift 包锁定 Capacitor 8.6.0。public 由 dist 生成，干净检出不能跳过同步。自动签名未指定团队 | 保留现有配置、UIBackgroundModes audio、ATS 本地网络例外。Files 选择器无需 MediaStore 权限。未发现明确的构建阻断 | Linux 可验证 Web 构建和同步，SPM 解析、链接、签名及归档需 Mac |
| 核心失效 | 缺少远程拖动，stop 在 JS 丢失，暂停时无心跳，Web 与 Swift 同时发布 | 第一批修改 FoliaMediaSession.swift、FoliaNativePlugin.swift、AppDelegate.swift、nativePlaybackBridge.ts、useNativeMediaActions.ts、useMediaSessionBridge.ts、App.tsx。iOS 由原生发布，拖动使用秒，状态推送使用毫秒，显示曲目和音轨对齐。支持网络图和 WebView 本地缩略图，停止清除系统信息，保留队列 | 单测覆盖事件分派、非法位置和推送去重。系统交互需真机 |
| 核心失效 | 中断后无条件恢复，旧输出消失未暂停 | 第一批在 FoliaMediaSession 与 usePlaybackTransportController 中结合 shouldResume、播放意愿、旧设备断开处理，失败记录日志 | 需真机。系统暂停、回收 WebContent 或后台冻结 JS 时，事件送达和自动切歌仍有风险 |
| 核心与体验 | iOS 被归入 Android，导入显示 Android 路径，Cookie 文件在共享 Documents，越界 Range 被夹到最后一个字节 | 第二批修改 platform/runtime.ts、nativeLocalMusic.ts、FoliaCookieJar.swift、FoliaLocalAudioServer.swift。拆分 ColorOS 与移动端能力，导入保留原有 ID，迁移 Cookie 到 Application Support，序列化写入，校验 URL，代理使用随机令牌，非法单段范围返回 416 | 平台判断有单测。迁移、CDN 认证、断网恢复和 Range 需实机。回滚旧版本后可能需重新登录 |
| UI 与体验 | 状态栏插件直接改 frame，整页回弹，部分渲染默认值只覆盖 Android | 第三批修改 SceneDelegate.swift、FoliaBridgeViewController.swift、nativeStatusBar.ts、frameRateLimiter.ts、VisualizerDiorama.tsx 等，采用 UIKit 安全区和 keyboardLayoutGuide，关闭外层回弹，复用移动端帧率策略。Capacitor 已设置内联播放和空手势限制 | 帧率工具有单测。触控、键盘、横屏与渲染耗时尚待实测 |

Android 专属代码保留在 android/、Android 构建脚本和 capacitor.config.json 的 android 节点。useNativeBackButton、AndroidPhoneFitSetting、AndroidImmersiveSetting、设备扫描入口已有平台判断。nativeAndroidBridge.ts 名称和扩展标识沿用原协议，承担双方通用的 HTTP、Cookie、消息与播放桥接。iOS 不申请所有文件权限，不模拟 Android 前台服务或退出。公开 HTTP 仍受 ATS 限制，未开放全局例外。未逐一登录全部音源或运行全部 Android 功能。

按 docs/IOS_PORT.md 采用系统媒体灵动岛。系统决定展示位置和按钮。没有 App 内胶囊、ActivityKit、Widget Extension 或实时歌词。保留 WKWebView 双音轨和既有 useSessionRestoreController 恢复逻辑。无法保证进程被杀后继续播放，强杀也不保证触发 applicationWillTerminate。

## macOS 与真机验收

1. 使用 Node 22+，执行 npm ci 和 npm run build:ios:archive。检查 Xcode 的 SPM 解析、Release 归档与 App.app/public/index.html。用 Xcode 打开 ios/App/App.xcodeproj，选择 App、开发团队和可签名 Bundle ID，核对 Background Modes 的 Audio，装到灵动岛机型和普通 iPhone。另测 iOS 15 与 iPad。
2. 分别播放有封面、无封面、本地和在线曲目。回桌面长按灵动岛，再打开锁屏、控制中心，核对歌名、歌手、专辑、封面、时长和进度。连续切三次，确认旧图不回写。播放中及暂停时分别拖到 0、50% 和末尾，暂停拖动不得自动发声。验证播放、暂停、上一首、下一首、耳机单击、停止及清空队列。
3. 锁屏至少十分钟并跨两首，记录是否静音、卡住、重复切歌。来电或 Siri 中断后分别测试允许恢复、手动暂停和不允许恢复。断开蓝牙及拔耳机时应暂停，重连后手动播放。观察控制台 Folia 日志并对照实际声音与进度。
4. 从旧版升级，验证 Cookie 登录保留及 Files 中旧 Cookie 文件消失。导入文件夹、取消、重复导入、重启离线播放和删除。测试酷狗、网易、酷我等登录和拖动，检查代理 OPTIONS、HEAD、206、416、Cookie 和 Referer。切换 Wi-Fi、蜂窝及飞行模式，确认失败有反馈且重试可用。
5. 打开全屏歌词并滚动，切换横竖屏、搜索框键盘与 iPad 分屏。检查顶部、底栏、Home Indicator、滚动和输入焦点。用 Instruments 的 Animation Hitches 和 Time Profiler 对比同一曲目一分钟，记录掉帧和内存。
6. 暂停、退后台、重新进入，再终止进程冷启动。核对队列、恢复位置和实际播放状态，不应有旧封面或无声播放态。记录机型、系统、音源、复现步骤及脱敏日志。

## 本轮 Linux 验证

通过 npm ci --ignore-scripts、tsc --noEmit、npm run cap:sync:ios、git diff --check。Vitest 定向运行 nativePlaybackBridge、nativeMediaActions、nativeAndroidBridge、nativeBackButton、frameRateLimiter、mediaSessionSync、mediaDiagnostics 共 36 项。静态核查 plist、Swift Sources 和构建后 index.html 一致性通过。Vite 报大分块、部分动态导入不能拆包及 crypto 浏览器外部化警告。未运行 Xcode 或真机测试。
