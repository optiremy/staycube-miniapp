# 快速修改小程序界面

## 固定设计要求

设计及评审要求见根目录 [`AGENTS.md`](AGENTS.md) 与适用的小程序设计规范。本文件仅记录人工编辑、源码定位、预览及测试方法。

在微信开发者工具里修改文件并保存，然后点击「编译」预览。改文字时，先在项目中全局搜索屏幕上看到的完整句子；中文界面文案主要在 [`miniprogram/data/locales/zh-CN.js`](miniprogram/data/locales/zh-CN.js)。英文等语言分别在同目录的 `en-US.js`、`de-DE.js` 等文件。修改引号内的文字即可，左侧字段名和逗号要保留。

开发者工具点选页面元素后，WXML 右侧常显示 `{{text.accessCodeTitle}}` 这样的变量。这是多语言页面的正常写法，中文原文在 `zh-CN.js` 中同名字段；改完保存、编译即可看到变化。例如，将“自助入住码”改名，搜索 `"accessCodeLabel": "自助入住码"`，只修改第二个引号里的内容。`\n` 表示换行。之前讨论中的“请在到店前完成以下登记”已不在当前页面，搜索时请以模拟器此刻显示的文字为准。

| 页面上看到的内容或变量 | 修改位置 |
| --- | --- |
| 标题、按钮、字段名称、一般提示，`text.xxx` | `miniprogram/data/locales/zh-CN.js` → `text` |
| 上传照片的提示，`depositCopy.xxx`、`foreignCopy.xxx` | 相应语言文件 → `depositProof`、`foreignDocuments` |
| 入住码查询失败提示，`lookupError...` | 相应语言文件 → `lookupErrors` |
| 入住须知逐条正文、签名须知，`rules.xxx` | 由现有服务端返回；本地文案文件无法修改 |
| 页面固定品牌字样、图标排列、控件顺序 | `miniprogram/pages/index/index.wxml`，按 `screen === 'language'`、`step === 0` 等区块定位 |
| 字号、颜色、边距、圆角、按钮尺寸 | `miniprogram/pages/index/index.wxss`，按类名查找；全局底色在 `miniprogram/app.wxss` |
| Logo、公安登记二维码、押金二维码图片 | `miniprogram/assets/` |

常用样式入口：`.page` 控制左右留白，`.hero-title` 和 `.screen-title` 控制标题，`.primary-button` 控制蓝色按钮，`.field-label` 控制字段名称，`.step-track` 控制登记进度，`.page-foot` 控制页脚。样式尺寸使用 `rpx`；在 375px 逻辑宽的设计基准下，`2rpx` 约为 `1px`。

改完后在开发者工具点击「编译」，用开发版测试码 `123456` 走页面流程。这个测试码不会提交登记或上传资料，但押金二维码仍是真实图片，页面检查时不要扫码付款。金额、公安登记要求、上传要求和须知正文涉及实际业务，不能只改屏幕文字；这些内容需要与现有 Web 流程和服务端规则一起核对。
