# Android 签名密钥

这个目录**故意不随 `expo prebuild` 重建**。`AI-App/android/` 是生成物，一次
`expo prebuild --clean`（或删掉 `android/` 重来）就会把密钥、密码、以及
`build.gradle` 里的签名接线**同时销毁**，而且没有任何提交能回滚。密钥丢了
= 已经装到用户手机上的 App 永远无法再更新，只能换包名重新上架、老用户全丢。

## 这里有什么

| 文件 | 作用 | 是否入库 |
|---|---|---|
| `fanyi-release.jks` | 签名密钥库本体 | **否**，被本目录 `.gitignore` 排除 |
| `keystore.properties` | 密码与别名 | **否**，同上 |
| `fanyi-keystore-*.enc` | 异地备份用的加密包 | **否**，同上 |

本目录里的副本是**权威副本**；`AI-App/android/` 里的那两份只是构建时需要就在那个位置。

## 恢复：prebuild 之后把文件放回原位

```sh
cp AI-App/keystore/fanyi-release.jks   AI-App/android/app/
cp AI-App/keystore/keystore.properties AI-App/android/
```

放回去就够了 —— `build.gradle` 是在构建时读 `keystore.properties` 的，只要那段
`signingConfigs` 还在，不用改别的。

## 恢复：`build.gradle` 里那段签名接线被 prebuild 覆盖掉了

`expo prebuild`（不带 `--clean`）实测会保留下面这段，但如果被覆盖，把这段贴回
`AI-App/android/app/build.gradle` 的 `android { }` 里：

```groovy
    signingConfigs {
        debug {
            storeFile file('debug.keystore')
            storePassword 'android'
            keyAlias 'androiddebugkey'
            keyPassword 'android'
        }
        release {
            def ksPropsFile = rootProject.file("keystore.properties")
            if (ksPropsFile.exists()) {
                def ksProps = new Properties()
                ksPropsFile.withInputStream { ksProps.load(it) }
                storeFile file(ksProps['FANYI_STORE_FILE'])
                storePassword ksProps['FANYI_STORE_PASSWORD']
                keyAlias ksProps['FANYI_KEY_ALIAS']
                keyPassword ksProps['FANYI_KEY_PASSWORD']
            }
        }
    }
```

以及 `buildTypes.release` 里这一行，让密钥缺失时自动退回 debug 签名而不是构建失败：

```groovy
            signingConfig signingConfigs.release.storeFile ? signingConfigs.release : signingConfigs.debug
```

## 出异地加密副本

```sh
node tools/keystore-pack.mjs
```

会要求输入一个口令（输入时不显示）。**这个口令只有你自己知道，任何聊天记录、
任何文件里都不要留它的明文** —— 加密包和口令放在一起等于没加密。

脚本会在内存里把刚写出的加密包解开、逐个比对 sha256，打印 `VERIFY PASS` 才算成。
产物是本目录下的 `fanyi-keystore-YYYYMMDD.enc`，把它拷到 U 盘或网盘都可以。

## 验签（确认手上的包确实是这个密钥签的）

```sh
"$ANDROID_HOME/build-tools/8.14.3/apksigner" verify --print-certs AI-App/dist/fanyi-1.0.0.apk
```

证书指纹（12-22 从 `fanyi-release.jks` 导出的 DER 现算，与 `.debug-tmp/filing-values.md`
记的值一致）：

```
SHA-1  B8105A967908D1B11DDD5333C37772282C22AE23
MD5    a5b756c24b6092d30dc953ff6da468fe
```

`apksigner verify --print-certs` 的输出要和上面逐字符相同，才算手上这个包确实是
这把密钥签的。
