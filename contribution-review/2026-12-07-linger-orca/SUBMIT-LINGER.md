# simplexai-labs/linger：20 项PR预填入口

40项完整交付见 [README](README.md)；当前各仓库上游 PR 创建数及 merged 数均为 0。

每个链接都已填好上游 main、你的独立分支、PR 标题和完整正文。GitHub 登录后确认内容并创建即可。L14–L20 的完整 Web 门禁受环境阻塞，应先选择 Create draft pull request。

## L01

**飞书草稿保留 inline 文本正文，避免重建后正文丢失**

`fix(teamhub): retain inline text bodies when rebuilding Feishu drafts`

[打开预填 PR](https://github.com/simplexai-labs/linger/compare/main...Afloat16:afloat16/fix-feishu-inline-bodies-20261207?quick_pull=1&title=fix%28teamhub%29%3A+retain+inline+text+bodies+when+rebuilding+Feishu+drafts&body=%23%23+What+and+why%0A%0AAn+unnamed+%60text%2Fplain%60+or+%60text%2Fhtml%60+MIME+part+with+%60Content-Disposition%3A+inline%60+is+currently+classified+as+an+attachment.+Editing+and+rebuilding+that+draft+leaves+the+editable+body+empty.%0A%0ARecognize+unnamed%2C+CID-free+inline+text+parts+as+bodies.+Named+files+and+CID-bearing+parts+retain+their+attachment+handling.%0A%0A%23%23+How+it+was+verified%0A%0ABase%3A+%605d3a4d3367e1363b997ce838d80f6e2167d7e1e9%60.+Linux%2C+Go+1.26.5.%0A%0A-+Real+%60ParseMessage+-%3E+BuildMessage+-%3E+ParseMessage%60+regressions+cover+plain+text+and+HTML.+Both+fail+on+the+base+because+the+body+becomes+an+unnamed+attachment%2C+and+both+preserve+the+body+after+the+fix.+A+named+inline+text-file+control+remains+an+attachment.%0A-+%60go+test+.%2Finternal%2Ffeishu+.%2Ftests%2Fintegration%2Flayout+-count%3D1+-timeout+60s%60+passed+on+this+independent+branch.%0A-+%60make+-C+apps%2Fteamhub+fmt-check%60+and+%60git+diff+--check%60+passed.%0A-+Full+repository+validation+was+unavailable+in+the+sparse+environment+because+workspace+dependencies+and+the+required+Node+26.5+were+not+installed.+The+TeamHub+fast+checks+listed+in+CONTRIBUTING+passed+as+above.%0A%0A-+%5Bx%5D+Focused+tests+for+the+changed+behavior%0A-+%5Bx%5D+%60make+check+BASE%3Dorigin%2F%3Ctarget-branch%3E%60+or+the+fast+checks+of+every+touched+app%0A-+%5Bx%5D+Contracts+regenerated+if+%60contracts%2Fopenapi%2F%60+changed+%28not+applicable%3B+contracts+unchanged%29%0A%0A%23%23+Boundary%0A%0AThe+TeamHub+guidance+records+the+distinction+between+editable+inline+bodies+and+named%2FCID-bearing+attachments.+This+changes+Feishu+draft+parsing+only+and+adds+no+dependency+or+provider+request.%0A) · [查看已发布提交](https://github.com/Afloat16/linger/commit/2074cf48446b6e7a243e427fcfb6c36259210244)

TeamHub 包测试、fmt-check、布局检查通过。

## L02

**飞书草稿按原字符集解码，避免标题和正文乱码**

`fix(teamhub): decode Feishu draft text before rebuilding as UTF-8`

[打开预填 PR](https://github.com/simplexai-labs/linger/compare/main...Afloat16:afloat16/fix-feishu-draft-charsets-20261207?quick_pull=1&title=fix%28teamhub%29%3A+decode+Feishu+draft+text+before+rebuilding+as+UTF-8&body=%23%23+What+and+why%0A%0AFeishu+MIME+parsing+decodes+transfer+encoding+but+then+treats+the+resulting+body+bytes+as+UTF-8.+Rebuilding+a+Windows-1252+draft+labels+those+original+non-UTF-8+bytes+as+UTF-8%2C+corrupting+its+text%3B+an+encoded+Windows-1252+subject+also+remains+undecoded.%0A%0ADecode+declared+body+charsets+before+rebuilding+and+give+the+MIME+header+decoder+the+same+charset+reader.+Unsupported+body+charsets+return+the+existing+malformed-message+error+rather+than+silently+relabeling+the+bytes.+This+uses+an+existing+dependency.%0A%0A%23%23+How+it+was+verified%0A%0ABase%3A+%605d3a4d3367e1363b997ce838d80f6e2167d7e1e9%60.+Linux%2C+Go+1.26.5.%0A%0A-+Real+parse%2Fbuild%2Fparse+regressions+cover+Windows-1252+plain+text+and+HTML%2C+including+accented+text%2C+a+currency+symbol+and+an+encoded+subject.+The+base+leaves+invalid+UTF-8+bytes+and+an+encoded+subject%2C+and+accepts+an+unsupported+charset.+The+corrected+round+trips+preserve+text+and+subject%3B+the+unsupported+charset+is+rejected.%0A-+%60go+test+.%2Finternal%2Ffeishu+.%2Ftests%2Fintegration%2Flayout+-count%3D1+-timeout+60s%60+passed+on+this+independent+branch.%0A-+%60make+-C+apps%2Fteamhub+fmt-check%60+and+%60git+diff+--check%60+passed.%0A-+Full+repository+validation+was+unavailable+in+the+sparse+environment+because+workspace+dependencies+and+the+required+Node+26.5+were+not+installed.+The+TeamHub+fast+checks+listed+in+CONTRIBUTING+passed+as+above.%0A%0A-+%5Bx%5D+Focused+tests+for+the+changed+behavior%0A-+%5Bx%5D+%60make+check+BASE%3Dorigin%2F%3Ctarget-branch%3E%60+or+the+fast+checks+of+every+touched+app%0A-+%5Bx%5D+Contracts+regenerated+if+%60contracts%2Fopenapi%2F%60+changed+%28not+applicable%3B+contracts+unchanged%29%0A%0A%23%23+Boundary%0A%0AThe+TeamHub+guidance+records+decoding+before+UTF-8+serialization.+Conversion+is+limited+to+editable+body+text%3B+attachment+bytes+retain+their+existing+path.%0A) · [查看已发布提交](https://github.com/Afloat16/linger/commit/f4e95a750e16aa5edc6a88be64307fa4b964c848)

TeamHub 包测试、fmt-check、布局检查通过。

## L03

**Notion 导入保留已完成待办状态**

`fix(teamhub): preserve completed Notion tasks in imports`

[打开预填 PR](https://github.com/simplexai-labs/linger/compare/main...Afloat16:afloat16/fix-notion-completed-todos-20261207?quick_pull=1&title=fix%28teamhub%29%3A+preserve+completed+Notion+tasks+in+imports&body=%23%23+What+and+why%0A%0AEvery+imported+Notion+%60to_do%60+block+is+rendered+as+unchecked+because+the+wire+model+discards+the+%60checked%60+field.+Completed+tasks+therefore+become+pending+tasks+in+the+imported+Document.%0A%0ARead+the+provider%27s+boolean+and+render+%60%5Bx%5D%60+for+completed+tasks+while+preserving+%60%5B+%5D%60+for+pending+tasks.%0A%0A%23%23+How+it+was+verified%0A%0ABase%3A+%605d3a4d3367e1363b997ce838d80f6e2167d7e1e9%60.+Linux%2C+Go+1.26.5.%0A%0A-+A+real+HTTP-backed+%60GetNotionPage%60+import+contains+one+completed+and+one+pending+task.+On+the+base+both+are+unchecked%3B+the+corrected+Markdown+retains+the+two+distinct+states.%0A-+%60go+test+.%2Finternal%2Fcomposio+.%2Ftests%2Fintegration%2Flayout+-count%3D1+-timeout+60s%60+passed+on+this+independent+branch.%0A-+%60make+-C+apps%2Fteamhub+fmt-check%60+and+%60git+diff+--check%60+passed.%0A-+Full+repository+validation+was+unavailable+in+the+sparse+environment+because+workspace+dependencies+and+the+required+Node+26.5+were+not+installed.+The+TeamHub+fast+checks+listed+in+CONTRIBUTING+passed+as+above.%0A%0A-+%5Bx%5D+Focused+tests+for+the+changed+behavior%0A-+%5Bx%5D+%60make+check+BASE%3Dorigin%2F%3Ctarget-branch%3E%60+or+the+fast+checks+of+every+touched+app%0A-+%5Bx%5D+Contracts+regenerated+if+%60contracts%2Fopenapi%2F%60+changed+%28not+applicable%3B+contracts+unchanged%29%0A%0A%23%23+Boundary%0A%0AThe+TeamHub+guidance+records+task-state+preservation.+This+changes+imported+content+only%2C+with+no+new+provider+calls+or+public+contract+fields.%0A) · [查看已发布提交](https://github.com/Afloat16/linger/commit/8279f1b823460d8ecbde35e8cd01e7d8a6268fe8)

TeamHub 包测试、fmt-check、布局检查通过。

## L04

**Notion 导入保留数字精度**

`fix(teamhub): preserve Notion numeric values in imports`

[打开预填 PR](https://github.com/simplexai-labs/linger/compare/main...Afloat16:afloat16/fix-notion-number-precision-20261207?quick_pull=1&title=fix%28teamhub%29%3A+preserve+Notion+numeric+values+in+imports&body=%23%23+What+and+why%0A%0ANotion+number+properties+are+decoded+through+%60float64%60+and+formatted+to+six+decimal+places.+That+turns+small+values+into+zero%2C+rounds+fractional+values+and+can+lose+digits+from+large+integer+wire+values+before+they+enter+the+imported+Document.%0A%0AKeep+the+provider+number+as+%60json.Number%60+and+render+its+original+number+text.+Null+values+retain+their+existing+omission+behavior.%0A%0A%23%23+How+it+was+verified%0A%0ABase%3A+%605d3a4d3367e1363b997ce838d80f6e2167d7e1e9%60.+Linux%2C+Go+1.26.5.%0A%0A-+A+real+HTTP-backed+%60GetNotionDatabase%60+regression+covers+a+tiny+decimal%2C+a+long+fractional+value%2C+a+large+integer+wire+value%2C+exponent+notation%2C+zero+and+null.+The+base+rounds+or+zeroes+four+cases%3B+the+corrected+Markdown+preserves+the+supplied+numeric+values.%0A-+%60go+test+.%2Finternal%2Fcomposio+.%2Ftests%2Fintegration%2Flayout+-count%3D1+-timeout+60s%60+passed+on+this+independent+branch.%0A-+%60make+-C+apps%2Fteamhub+fmt-check%60+and+%60git+diff+--check%60+passed.%0A-+Full+repository+validation+was+unavailable+in+the+sparse+environment+because+workspace+dependencies+and+the+required+Node+26.5+were+not+installed.+The+TeamHub+fast+checks+listed+in+CONTRIBUTING+passed+as+above.%0A%0A-+%5Bx%5D+Focused+tests+for+the+changed+behavior%0A-+%5Bx%5D+%60make+check+BASE%3Dorigin%2F%3Ctarget-branch%3E%60+or+the+fast+checks+of+every+touched+app%0A-+%5Bx%5D+Contracts+regenerated+if+%60contracts%2Fopenapi%2F%60+changed+%28not+applicable%3B+contracts+unchanged%29%0A%0A%23%23+Boundary%0A%0AThe+TeamHub+guidance+records+numeric+fidelity.+This+preserves+the+JSON+number+supplied+by+the+provider%3B+it+does+not+infer+precision+the+provider+did+not+supply.+No+dependency+or+provider+request+is+added.%0A) · [查看已发布提交](https://github.com/Afloat16/linger/commit/1fc8fc55b8f891df32e5e1fe515458f2a5cd1221)

TeamHub 包测试、fmt-check、布局检查通过。

## L05

**稳定 Notion 属性和 GitHub 资料字段顺序，减少无意义变化**

`fix(teamhub): keep imported property ordering stable`

[打开预填 PR](https://github.com/simplexai-labs/linger/compare/main...Afloat16:afloat16/fix-import-stable-property-order-20261207?quick_pull=1&title=fix%28teamhub%29%3A+keep+imported+property+ordering+stable&body=%23%23+What+and+why%0A%0ANotion+database+property+labels+and+GitHub+profile+metadata+are+rendered+by+iterating+Go+maps.+The+same+source+data+can+therefore+produce+different+Markdown+on+repeated+imports%2C+creating+content+churn+unrelated+to+an+actual+source+update.%0A%0ASort+Notion+property+names+and+render+GitHub+profile+metadata+in+a+fixed+field+order.+These+two+sites+share+the+same+map-ordering+defect+and+are+handled+in+one+change.%0A%0A%23%23+How+it+was+verified%0A%0ABase%3A+%605d3a4d3367e1363b997ce838d80f6e2167d7e1e9%60.+Linux%2C+Go+1.26.5.%0A%0A-+The+tests+import+a+Notion+database+through+a+real+HTTP+fixture+and+render+a+GitHub+profile+through+the+production+document+renderer.+Each+is+repeated+32+times+against+exact+expected+Markdown.+Both+regressions+fail+on+the+base+due+to+varying+field+order+and+pass+with+stable+ordering.%0A-+%60go+test+.%2Finternal%2Fcomposio+.%2Ftests%2Fintegration%2Flayout+-count%3D1+-timeout+60s%60+passed+on+this+independent+branch.%0A-+%60make+-C+apps%2Fteamhub+fmt-check%60+and+%60git+diff+--check%60+passed.%0A-+Full+repository+validation+was+unavailable+in+the+sparse+environment+because+workspace+dependencies+and+the+required+Node+26.5+were+not+installed.+The+TeamHub+fast+checks+listed+in+CONTRIBUTING+passed+as+above.%0A%0A-+%5Bx%5D+Focused+tests+for+the+changed+behavior%0A-+%5Bx%5D+%60make+check+BASE%3Dorigin%2F%3Ctarget-branch%3E%60+or+the+fast+checks+of+every+touched+app%0A-+%5Bx%5D+Contracts+regenerated+if+%60contracts%2Fopenapi%2F%60+changed+%28not+applicable%3B+contracts+unchanged%29%0A%0A%23%23+Boundary%0A%0AThe+TeamHub+guidance+records+deterministic+property+and+metadata+order.+Values%2C+selected+source+fields+and+provider+calls+retain+their+existing+behavior.%0A) · [查看已发布提交](https://github.com/Afloat16/linger/commit/3315ca26f09f02c776e99797f922ab7e2c2d1685)

TeamHub 包测试、fmt-check、布局检查通过。

## L06

**Notion 代码块保留内部反引号围栏**

`fix(teamhub): keep embedded fences literal in Notion code`

[打开预填 PR](https://github.com/simplexai-labs/linger/compare/main...Afloat16:afloat16/fix-notion-code-fences-20261207?quick_pull=1&title=fix%28teamhub%29%3A+keep+embedded+fences+literal+in+Notion+code&body=%23%23+What+and+why%0A%0ANotion+code+blocks+are+always+wrapped+in+three+backticks.+A+code+sample+that+contains+its+own+three-backtick+fence+closes+that+wrapper+early%2C+turning+part+of+the+sample+into+document+formatting.%0A%0AChoose+a+wrapper+longer+than+every+backtick+run+inside+the+supplied+code.+Ordinary+code+keeps+the+existing+three-backtick+form.%0A%0A%23%23+How+it+was+verified%0A%0ABase%3A+%605d3a4d3367e1363b997ce838d80f6e2167d7e1e9%60.+Linux%2C+Go+1.26.5.%0A%0A-+Real+HTTP-backed+%60GetNotionPage%60+imports+cover+ordinary+code%2C+a+Markdown+example+with+an+embedded+triple+fence+and+content+with+four+backticks.+The+two+embedded-fence+cases+fail+on+the+base+and+preserve+their+literal+code+after+the+fix%3B+the+ordinary-code+control+remains+unchanged.%0A-+%60go+test+.%2Finternal%2Fcomposio+.%2Ftests%2Fintegration%2Flayout+-count%3D1+-timeout+60s%60+passed+on+this+independent+branch.%0A-+%60make+-C+apps%2Fteamhub+fmt-check%60+and+%60git+diff+--check%60+passed.%0A-+Full+repository+validation+was+unavailable+in+the+sparse+environment+because+workspace+dependencies+and+the+required+Node+26.5+were+not+installed.+The+TeamHub+fast+checks+listed+in+CONTRIBUTING+passed+as+above.%0A%0A-+%5Bx%5D+Focused+tests+for+the+changed+behavior%0A-+%5Bx%5D+%60make+check+BASE%3Dorigin%2F%3Ctarget-branch%3E%60+or+the+fast+checks+of+every+touched+app%0A-+%5Bx%5D+Contracts+regenerated+if+%60contracts%2Fopenapi%2F%60+changed+%28not+applicable%3B+contracts+unchanged%29%0A%0A%23%23+Boundary%0A%0AThe+TeamHub+guidance+records+safe+code+wrappers.+Text-run+concatenation+and+code+text+are+preserved%2C+and+no+dependency+or+extra+request+is+introduced.%0A) · [查看已发布提交](https://github.com/Afloat16/linger/commit/94749fb56715b9be5f8ab86dc9b080b02d71fef3)

TeamHub 包测试、fmt-check、布局检查通过。

## L07

**Slack 遇到带下一页游标的空页仍继续读取**

`fix(teamhub): follow Slack cursors after empty pages`

[打开预填 PR](https://github.com/simplexai-labs/linger/compare/main...Afloat16:afloat16/fix-slack-empty-page-continuations-20261207?quick_pull=1&title=fix%28teamhub%29%3A+follow+Slack+cursors+after+empty+pages&body=%23%23+What+and+why%0A%0ASlack+history+and+thread-reply+imports+stop+whenever+a+response+contains+no+messages%2C+even+when+Slack+supplies+a+continuation+cursor.+That+can+report+a+successful+import+while+silently+omitting+later+messages.%0A%0AFollow+non-empty+continuation+cursors+for+both+history+and+replies.+The+existing+provider-call+budgets+still+bound+every+request%3B+exhausting+one+returns+the+existing+coverage-limit+error+instead+of+treating+incomplete+coverage+as+success.+Slack%27s+%5Bpagination+contract%5D%28https%3A%2F%2Fdocs.slack.dev%2Fapis%2Fweb-api%2Fpagination%2F%29+makes+the+cursor+the+end-of-results+signal.%0A%0A%23%23+How+it+was+verified%0A%0ABase%3A+%605d3a4d3367e1363b997ce838d80f6e2167d7e1e9%60.+Linux%2C+Go+1.26.5.%0A%0A-+The+new+regression+exercises+%60FetchSlackDocuments%60+through+a+real+HTTP+fixture%3A+an+empty+history+page+leads+to+a+parent+message%2C+and+an+empty+reply+page+leads+to+its+reply.+On+the+base%2C+the+import+stops+after+one+call+and+returns+zero+Documents.+The+corrected+import+retains+both+messages+in+one+Document+after+four+calls.%0A-+Controls+verify+that+a+one-call+history+budget+and+a+three-call+overall+budget+return+coverage-limit+errors+rather+than+silently+succeeding.%0A-+%60go+test+.%2Finternal%2Fcomposio+.%2Ftests%2Fintegration%2Flayout+-count%3D1%60+passed.%0A-+%60make+-C+apps%2Fteamhub+fmt-check%60+and+%60git+diff+--check%60+passed.%0A-+The+repository-wide+%60make+check%60+was+attempted%2C+but+this+sparse+checkout+has+no+installed+workspace+dependencies+and+Node+24+rather+than+the+required+Node+26.5.+The+TeamHub-specific+fast+checks+listed+in+CONTRIBUTING+passed+as+above.%0A%0A-+%5Bx%5D+Focused+tests+for+the+changed+behavior%0A-+%5Bx%5D+%60make+check+BASE%3Dorigin%2F%3Ctarget-branch%3E%60+or+the+fast+checks+of+every+touched+app%0A-+%5Bx%5D+Contracts+regenerated+if+%60contracts%2Fopenapi%2F%60+changed+%28not+applicable%3B+contracts+unchanged%29%0A%0A%23%23+Boundary%0A%0AThe+TeamHub+guidance+records+the+empty-page+continuation+and+provider-budget+behavior.+This+changes+background+Slack+imports+only.+It+adds+no+work+to+the+user-message-to-provider-ready+path+and+introduces+no+new+dependency.%0A) · [查看已发布提交](https://github.com/Afloat16/linger/commit/f5c7ca64eebc5f235375dd9cf493e86f16106909)

TeamHub 包测试、fmt-check、布局检查通过。

## L08

**邮件 HTML 转文本保留表格单元格和行边界**

`fix(teamhub): separate table cells in mail text`

[打开预填 PR](https://github.com/simplexai-labs/linger/compare/main...Afloat16:afloat16/fix-mail-html-table-boundaries-20261207?quick_pull=1&title=fix%28teamhub%29%3A+separate+table+cells+in+mail+text&body=%23%23+What+and+why%0A%0AThe+TeamHub+mail+HTML+flattener+concatenates+text+from+adjacent+table+cells+and+rows.+An+invoice+row+such+as+%60Widget%60%2C+%602%60%2C+%60%2410%60+becomes+%60Widget2%2410%60%3B+successive+rows+also+run+together+before+mail+listeners+and+authored+evidence+consume+them.%0A%0ASeparate+%60td%60%2F%60th%60+cells+with+spaces+and+table+rows+with+line+breaks.+Inline+fragments+remain+contiguous%2C+and+authored-history+filtering+still+applies.+This+affects+the+Go+mail+listener%2Fevidence+path%3B+the+uploaded-HTML+document+converter+is+a+separate+path.%0A%0A%23%23+How+it+was+verified%0A%0ABase%3A+%605d3a4d3367e1363b997ce838d80f6e2167d7e1e9%60.+Linux%2C+Go+1.26.5.%0A%0A-+The+regression+passes+a+real+HTML+table+through+%60PollMailBody%60+and+MIME-backed+authored-body+extraction.+Both+fail+on+the+base+with+concatenated+headers+and+values.+The+corrected+text+preserves+row%2Fcell+boundaries%2C+keeps+an+address+split+across+inline+spans+intact%2C+and+excludes+a+quoted+old+table+from+authored+evidence.%0A-+%60go+test+.%2Finternal%2Fcomposio+.%2Ftests%2Fintegration%2Flayout+-count%3D1+-timeout+60s%60+passed+on+this+independent+branch.%0A-+%60make+-C+apps%2Fteamhub+fmt-check%60+and+%60git+diff+--check%60+passed.%0A-+Full+repository+validation+was+unavailable+in+the+sparse+environment+because+workspace+dependencies+and+the+required+Node+26.5+were+not+installed.+The+TeamHub+fast+checks+listed+in+CONTRIBUTING+passed+as+above.%0A%0A-+%5Bx%5D+Focused+tests+for+the+changed+behavior%0A-+%5Bx%5D+%60make+check+BASE%3Dorigin%2F%3Ctarget-branch%3E%60+or+the+fast+checks+of+every+touched+app%0A-+%5Bx%5D+Contracts+regenerated+if+%60contracts%2Fopenapi%2F%60+changed+%28not+applicable%3B+contracts+unchanged%29%0A%0A%23%23+Boundary%0A%0AThe+TeamHub+guidance+records+mail+table+text+boundaries.+This+does+not+introduce+another+HTML+conversion+service+or+a+dependency%3B+the+existing+HTML+parser+and+quote+filters+remain+in+use.%0A) · [查看已发布提交](https://github.com/Afloat16/linger/commit/a612efbd7eee64f36f657c660cb5e212a900aa61)

TeamHub 包测试、fmt-check、布局检查通过。

## L09

**Composio 请求正确传播取消与超时语义**

`fix(teamhub): preserve Composio request cancellation`

[打开预填 PR](https://github.com/simplexai-labs/linger/compare/main...Afloat16:afloat16/fix-composio-cancellation-errors-20261207?quick_pull=1&title=fix%28teamhub%29%3A+preserve+Composio+request+cancellation&body=%23%23+What+and+why%0A%0AThe+Composio+read-request+path+turns+a+canceled+HTTP+operation+into+a+generic+transport+error.+Both+request+paths+also+turn+cancellation+while+reading+the+response+body+into+an+invalid-response+error.+Callers+lose+%60errors.Is%28err%2C+context.Canceled%29%60+and+cannot+distinguish+stopped+work+from+a+service+failure.%0A%0AReturn+the+context+error+when+an+in-flight+request+or+failed+response+read+was+canceled%2C+matching+the+existing+single-attempt+transport+handling.+Existing+oversized-response+classification+is+retained.%0A%0A%23%23+How+it+was+verified%0A%0ABase%3A+%605d3a4d3367e1363b997ce838d80f6e2167d7e1e9%60.+Linux%2C+Go+1.26.5.%0A%0A-+Real+HTTP+tests+cancel+read+and+single-attempt+operations+before+response+headers+and+during+body+decoding.+A+transport+observer+only+signals+the+first+actual+network-body+read+so+the+body+cases+target+the+decoding+phase+deterministically.+Three+cases+fail+on+the+base+with+generic+errors%3B+all+four+return+%60context.Canceled%60+after+the+fix.%0A-+%60go+test+.%2Finternal%2Fcomposio+.%2Ftests%2Fintegration%2Flayout+-count%3D1+-timeout+60s%60+passed+on+this+independent+branch.%0A-+%60make+-C+apps%2Fteamhub+fmt-check%60+and+%60git+diff+--check%60+passed.%0A-+Full+repository+validation+was+unavailable+in+the+sparse+environment+because+workspace+dependencies+and+the+required+Node+26.5+were+not+installed.+The+TeamHub+fast+checks+listed+in+CONTRIBUTING+passed+as+above.%0A%0A-+%5Bx%5D+Focused+tests+for+the+changed+behavior%0A-+%5Bx%5D+%60make+check+BASE%3Dorigin%2F%3Ctarget-branch%3E%60+or+the+fast+checks+of+every+touched+app%0A-+%5Bx%5D+Contracts+regenerated+if+%60contracts%2Fopenapi%2F%60+changed+%28not+applicable%3B+contracts+unchanged%29%0A%0A%23%23+Boundary%0A%0AThe+TeamHub+guidance+records+cancellation+semantics.+This+changes+error+classification+only+and+adds+no+request%2C+retry+or+dependency.%0A) · [查看已发布提交](https://github.com/Afloat16/linger/commit/7073663646e2422263079aef698a9298461a9413)

TeamHub 包测试、fmt-check、布局检查通过。

## L10

**Calendar 无偏移时间按声明时区解释，并拒绝 DST 不存在时刻**

`fix(teamhub): import Calendar times with explicit local zones`

[打开预填 PR](https://github.com/simplexai-labs/linger/compare/main...Afloat16:afloat16/fix-google-calendar-zoned-local-times-20261207?quick_pull=1&title=fix%28teamhub%29%3A+import+Calendar+times+with+explicit+local+zones&body=%23%23+What+and+why%0A%0AGoogle+Calendar%27s+%5Bevent+contract%5D%28https%3A%2F%2Fdevelopers.google.com%2Fworkspace%2Fcalendar%2Fapi%2Fv3%2Freference%2Fevents%29+permits+a+date-time+without+a+numeric+offset+when+an+explicit+%60timeZone%60+is+present.+The+import+renderer+currently+accepts+only+offset-bearing+RFC3339+timestamps%2C+so+a+valid+event+can+fail+the+whole+document+batch.%0A%0AParse+offset-free+start+and+original-start+times+in+their+explicit+IANA+zone.+Reject+nonexistent+wall-clock+times+rather+than+allowing+time-zone+normalization+to+shift+the+import+day.+Ambiguous+fall-back+times+retain+their+declared+local+date%3B+imported+time+text+is+unchanged.%0A%0A%23%23+How+it+was+verified%0A%0ABase%3A+%605d3a4d3367e1363b997ce838d80f6e2167d7e1e9%60.+Linux%2C+Go+1.26.5.%0A%0A-+Real+HTTP-backed+event+listing+followed+by+the+production+document+renderer+covers+local+and+fractional+starts%2C+canceled+recurring+instances%2C+explicit-offset+events+and+a+repeated+DST+time.+Four+valid+cases+fail+on+the+base+and+pass+after+the+fix.+Controls+reject+a+missing+explicit+zone%2C+an+invalid+zone%2C+a+spring-forward+gap+and+a+skipped+midnight.%0A-+%60go+test+.%2Finternal%2Fcomposio+.%2Ftests%2Fintegration%2Flayout+-count%3D1+-timeout+60s%60+passed+on+this+independent+branch.%0A-+%60make+-C+apps%2Fteamhub+fmt-check%60+and+%60git+diff+--check%60+passed.%0A-+Full+repository+validation+was+unavailable+in+the+sparse+environment+because+workspace+dependencies+and+the+required+Node+26.5+were+not+installed.+The+TeamHub+fast+checks+listed+in+CONTRIBUTING+passed+as+above.%0A%0A-+%5Bx%5D+Focused+tests+for+the+changed+behavior%0A-+%5Bx%5D+%60make+check+BASE%3Dorigin%2F%3Ctarget-branch%3E%60+or+the+fast+checks+of+every+touched+app%0A-+%5Bx%5D+Contracts+regenerated+if+%60contracts%2Fopenapi%2F%60+changed+%28not+applicable%3B+contracts+unchanged%29%0A%0A%23%23+Boundary%0A%0AThe+TeamHub+guidance+records+accepted+local+timestamps+and+DST-gap+refusal.+This+changes+Document+day+grouping%3B+it+adds+no+provider+call+or+dependency.%0A) · [查看已发布提交](https://github.com/Afloat16/linger/commit/f24d2c6298d289302285284b3a080288bfd11139)

TeamHub 包测试、fmt-check、布局检查通过。

## L11

**浏览器扩展安全处理异常 relay 帧和 UTF-8 关闭原因**

`fix(chrome-extension): close malformed relay frames reliably`

[打开预填 PR](https://github.com/simplexai-labs/linger/compare/main...Afloat16:afloat16/fix-extension-relay-frame-validation-20261207?quick_pull=1&title=fix%28chrome-extension%29%3A+close+malformed+relay+frames+reliably&body=%23%23+What+and+why%0A%0AA+syntactically+valid+relay+frame+such+as+JSON+null+or+an+object-valued+params+field+can+escape+the+command+boundary.+A+long+multibyte+disconnect+reason+also+exceeds+the+WebSocket+123-byte+close-frame+limit+and+leaves+the+channel+open.+Validate+command+envelopes+before+dispatch+and+bound+close+reasons+by+UTF-8+bytes+without+splitting+characters.%0A%0A%23%23+How+it+was+verified%0A%0A-+Base%3A+%605d3a4d3367e1363b997ce838d80f6e2167d7e1e9%60.%0A-+Real+WebSocket+server+and+native+client%3A+the+base+failed+three+new+cases+%28and+produced+an+uncaught+null+access%29%3B+the+corrected+branch+passes+all+four+relay+cases.+The+complete+extension+check+passed+type+checking%2C+lint%2C+build%2C+and+24+tests+across+six+files.%0A-+Environment%3A+Node.js+24.22.3+on+Linux%3B+repository+engines+request+Node.js+26.5.0.%0A-+%5Bx%5D+Focused+tests%2C+including+base+negative+controls.%0A-+%5Bx%5D+%60pnpm+--filter+%40linger%2Fchrome-extension+check%60+using+the+pinned+pnpm+11.7.0.%0A%0A%23%23+Boundary%0A%0ANo+protocol%2C+permission%2C+dependency%2C+or+CDP+navigation-policy+change.+Valid+command+ID+0+remains+supported.+Updated+the+extension+ownership+instructions.%0A) · [查看已发布提交](https://github.com/Afloat16/linger/commit/93c088fc95468ef2a44c6a5b4073d6f752011162)

Chrome 类型、lint、测试、构建通过。

## L12

**忽略被替换的 native port 的迟到消息**

`fix(chrome-extension): ignore replaced native-port messages`

[打开预填 PR](https://github.com/simplexai-labs/linger/compare/main...Afloat16:afloat16/fix-extension-native-port-generation-20261207?quick_pull=1&title=fix%28chrome-extension%29%3A+ignore+replaced+native-port+messages&body=%23%23+What+and+why%0A%0AA+queued+push+from+a+disconnected+native-messaging+port+can+still+notify+current+subscribers+after+a+replacement+port+has+connected.+Ignore+messages+whose+captured+port+is+no+longer+the+active+port%3B+current-port+delivery+remains+unchanged.%0A%0A%23%23+How+it+was+verified%0A%0A-+Base%3A+%605d3a4d3367e1363b997ce838d80f6e2167d7e1e9%60.%0A-+The+new+replacement-port+regression+fails+on+the+base+and+passes+with+the+fix.+The+complete+extension+check+passed+type+checking%2C+lint%2C+build%2C+and+21+tests+across+five+files.%0A-+Environment%3A+Node.js+24.22.3+on+Linux%3B+repository+engines+request+Node.js+26.5.0.%0A-+%5Bx%5D+Focused+tests%2C+including+base+negative+controls.%0A-+%5Bx%5D+%60pnpm+--filter+%40linger%2Fchrome-extension+check%60+using+the+pinned+pnpm+11.7.0.%0A%0A%23%23+Boundary%0A%0ANo+native+wire-format+or+reconnect-policy+change.+This+guards+messages+from+the+obsolete+browser+port%3B+the+upstream+native+subscribe+replacement+fix+in+%23912+addresses+a+different+server-side+race.+Updated+the+extension+ownership+instructions.%0A) · [查看已发布提交](https://github.com/Afloat16/linger/commit/a6058a892fd7b031fda92d1d7c7fd3d2a2f559cb)

Chrome 类型、lint、测试、构建通过。

## L13

**会话结束等待正在进行的标签分组操作，避免孤立分组**

`fix(chrome-extension): drain group moves before session cleanup`

[打开预填 PR](https://github.com/simplexai-labs/linger/compare/main...Afloat16:afloat16/fix-extension-group-close-race-20261207?quick_pull=1&title=fix%28chrome-extension%29%3A+drain+group+moves+before+session+cleanup&body=%23%23+What+and+why%0A%0AIf+a+session+ends+while+Chrome+is+still+creating+its+tab+group%2C+cleanup+can+run+before+the+new+group+ID+is+registered.+The+completed+group+then+keeps+the+active-session+color+and+title+after+ownership+has+ended.+Serialize+group+moves+per+session%2C+unregister+on+orphaning%2C+and+drain+an+in-flight+move+before+marking+retained+groups+inactive.%0A%0A%23%23+How+it+was+verified%0A%0A-+Base%3A+%605d3a4d3367e1363b997ce838d80f6e2167d7e1e9%60.%0A-+A+deferred+chrome.tabs.group+regression+leaves+the+group+purple+on+the+base+and+turns+it+grey+with+the+fix%2C+while+preserving+the+navigated+tab+and+releasing+ownership.+The+complete+extension+check+passed+type+checking%2C+lint%2C+build%2C+and+21+tests+across+five+files.%0A-+Environment%3A+Node.js+24.22.3+on+Linux%3B+repository+engines+request+Node.js+26.5.0.%0A-+%5Bx%5D+Focused+tests%2C+including+base+negative+controls.%0A-+%5Bx%5D+%60pnpm+--filter+%40linger%2Fchrome-extension+check%60+using+the+pinned+pnpm+11.7.0.%0A%0A%23%23+Boundary%0A%0ANo+extra+permissions+or+tab-closing+policy+changes.+The+upstream+stale-tab+reread+in+%23912+concerns+pending+moves+and+user+tab+relocation%3B+this+fix+orders+session+teardown+after+group+creation.+Updated+the+extension+ownership+instructions.%0A) · [查看已发布提交](https://github.com/Afloat16/linger/commit/bedf85a99e08d5d59574d9a6d32eb007efc0240d)

Chrome 类型、lint、测试、构建通过。

## L14

**PDF 换行修复保留原始二进制字节**

`fix(web): preserve PDF bytes during newline repair`

[打开预填 PR](https://github.com/simplexai-labs/linger/compare/main...Afloat16:afloat16/fix-web-pdf-byte-preservation-20261207?quick_pull=1&title=fix%28web%29%3A+preserve+PDF+bytes+during+newline+repair&body=%23%23+What+and+why%0A%0AThe+escaped-newline+PDF+repair+currently+decodes+binary+bytes+as+Latin-1+and+re-encodes+them+as+UTF-8%2C+corrupting+non-ASCII+PDF+data.+It+can+also+rewrite+a+valid+CR-only+PDF+when+a+string+contains+literal+backslash-n.+Replace+only+the+matching+ASCII+byte+pair+and+recognize+both+real+CR+and+LF+as+existing+line+endings.%0A%0A%23%23+How+it+was+verified%0A%0A-+Base%3A+%605d3a4d3367e1363b997ce838d80f6e2167d7e1e9%60.%0A-+The+existing+PDF+byte+test+file+passes+all+four+tests+in+an+isolated+Vitest+harness+importing+the+production+module.+The+two+new+byte-preservation+and+CR-only+cases+fail+on+the+base.+Formatting+and+git+diff+--check+pass.%0A-+Environment%3A+Node.js+24.22.3+on+Linux%3B+repository+engines+request+Node.js+26.5.0.%0A-+%5Bx%5D+Focused+production-module+regression+checks%2C+including+base+negative+controls.%0A-+%5B+%5D+Full+%60make+check-web%60+%28type+checking%2C+lint%2C+unit+suite%2C+React+Doctor%29.+A+frozen+filtered+workspace+dependency+installation+was+attempted+and+failed+with+ENOSPC.+The+repository+dependency+guard+previously+reported+ERR_PNPM_VERIFY_DEPS_BEFORE_RUN%3B+it+was+not+disabled.+The+full+Web+gate+remains+unexecuted.%0A%0A%23%23+Boundary%0A%0AThe+existing+size+and+PDF-header+guards+remain.+This+changes+only+the+narrow+escaped-newline+repair+and+adds+no+dependency+or+renderer+change.+Updated+the+Web+ownership+instructions.%0A) · [查看已发布提交](https://github.com/Afloat16/linger/commit/29e8a269eaedc6a41394cfb529da6ff88ffcac8b)

专项验证通过；Web 完整门禁受 ENOSPC 阻塞。

## L15

**文档历史 diff 排除不变前后文，降低大文档小改动的内存开销**

`perf(web): exclude unchanged context from document history diff`

[打开预填 PR](https://github.com/simplexai-labs/linger/compare/main...Afloat16:afloat16/perf-document-history-common-context-20261207?quick_pull=1&title=perf%28web%29%3A+exclude+unchanged+context+from+document+history+diff&body=%23%23+What+and+why%0A%0ADocument+history+currently+allocates+a+full+line-by-line+LCS+matrix+even+when+only+one+line+changes.+Remove+the+shared+prefix+and+suffix+from+the+matrix+calculation%2C+preserve+their+original+line+IDs%2C+and+offset+IDs+in+the+changed+region.+Local+edits+in+long+documents+then+avoid+the+unchanged+cross-product.%0A%0A%23%23+How+it+was+verified%0A%0A-+Base%3A+%605d3a4d3367e1363b997ce838d80f6e2167d7e1e9%60.%0A-+All+five+actual+history-diff+tests+pass+in+an+isolated+Vitest+harness%2C+including+original+line+indices+and+repeated-line+reconstruction.+A+direct+production-module+probe+comparing+6%2C000+lines+with+one+changed+line+exhausts+a+96+MiB+V8+heap+on+the+base%3B+the+fixed+branch+returns+6%2C001+rows+using+about+13.2+MB+reported+heap+in+the+observed+run.+Formatting+and+git+diff+--check+pass.%0A-+Environment%3A+Node.js+24.22.3+on+Linux%3B+repository+engines+request+Node.js+26.5.0.%0A-+%5Bx%5D+Focused+production-module+regression+checks%2C+including+base+negative+controls.%0A-+%5B+%5D+Full+%60make+check-web%60+%28type+checking%2C+lint%2C+unit+suite%2C+React+Doctor%29.+A+frozen+filtered+workspace+dependency+installation+was+attempted+and+failed+with+ENOSPC.+The+repository+dependency+guard+previously+reported+ERR_PNPM_VERIFY_DEPS_BEFORE_RUN%3B+it+was+not+disabled.+The+full+Web+gate+remains+unexecuted.%0A%0A%23%23+Boundary%0A%0AThe+changed+middle+still+uses+the+existing+quadratic+LCS+algorithm%3B+this+does+not+bound+memory+for+wholly+different+documents.+Repeated-line+ties+may+choose+another+valid+alignment.+Updated+the+Document+ownership+instructions.%0A) · [查看已发布提交](https://github.com/Afloat16/linger/commit/04194ae4107e83e6775c719bd3a2747ec67c8c5d)

专项验证通过；Web 完整门禁受 ENOSPC 阻塞。

## L16

**取消被拒绝的 range 响应 body，释放下载资源**

`fix(web): cancel rejected artifact range responses`

[打开预填 PR](https://github.com/simplexai-labs/linger/compare/main...Afloat16:afloat16/fix-web-range-body-cleanup-20261207?quick_pull=1&title=fix%28web%29%3A+cancel+rejected+artifact+range+responses&body=%23%23+What+and+why%0A%0AAn+artifact+range+request+rejects+a+response+with+the+wrong+status%2C+ETag%2C+or+Content-Range+before+reading+its+body%2C+but+leaves+that+body+transferring.+Cancel+the+unread+body+before+propagating+the+validation+error+so+failed+previews+release+the+transfer.%0A%0A%23%23+How+it+was+verified%0A%0A-+Base%3A+%605d3a4d3367e1363b997ce838d80f6e2167d7e1e9%60.%0A-+Four+real+ReadableStream+cancellation+regressions+fail+on+the+base.+With+the+fix%2C+all+five+tests+pass+in+an+isolated+Vitest+harness+importing+the+production+downloader%2C+including+a+valid+range+response.+Formatting+and+git+diff+--check+pass.%0A-+Environment%3A+Node.js+24.22.3+on+Linux%3B+repository+engines+request+Node.js+26.5.0.%0A-+%5Bx%5D+Focused+production-module+regression+checks%2C+including+base+negative+controls.%0A-+%5B+%5D+Full+%60make+check-web%60+%28type+checking%2C+lint%2C+unit+suite%2C+React+Doctor%29.+A+frozen+filtered+workspace+dependency+installation+was+attempted+and+failed+with+ENOSPC.+The+repository+dependency+guard+previously+reported+ERR_PNPM_VERIFY_DEPS_BEFORE_RUN%3B+it+was+not+disabled.+The+full+Web+gate+remains+unexecuted.%0A%0A%23%23+Boundary%0A%0AValidation+rules+and+the+successful+download+path+remain+unchanged.+Cancellation+failures+do+not+replace+the+original+validation+error.+Updated+the+Web+ownership+instructions.%0A) · [查看已发布提交](https://github.com/Afloat16/linger/commit/75ded419f2d089e61e4b85026eced7831ff432c4)

专项验证通过；Web 完整门禁受 ENOSPC 阻塞。

## L17

**附件暂存后再次检查取消状态，避免取消后仍发送消息**

`fix(web): honor cancellation before sending messages`

[打开预填 PR](https://github.com/simplexai-labs/linger/compare/main...Afloat16:afloat16/fix-web-cancel-before-message-post-20261207?quick_pull=1&title=fix%28web%29%3A+honor+cancellation+before+sending+messages&body=%23%23+What+and+why%0A%0AA+text-only+send%2C+or+a+send+reusing+staged+attachments%2C+yields+while+collecting+upload+results.+Cancelling+during+that+boundary+currently+still+creates+the+message.+Recheck+the+AbortSignal+after+staging+and+before+the+message+command+becomes+attempted%2C+allowing+existing+upload+cleanup+to+finish+without+posting+a+cancelled+message.%0A%0A%23%23+How+it+was+verified%0A%0A-+Base%3A+%605d3a4d3367e1363b997ce838d80f6e2167d7e1e9%60.%0A-+Both+new+cases+create+a+message+on+the+base+after+cancellation.+All+eight+sender+tests+pass+with+the+fix+in+an+isolated+Vitest+harness+using+the+actual+typed+client+and+existing+TeamHubTestServer.+Formatting+and+git+diff+--check+pass.%0A-+Environment%3A+Node.js+24.22.3+on+Linux%3B+repository+engines+request+Node.js+26.5.0.%0A-+%5Bx%5D+Focused+production-module+regression+checks%2C+including+base+negative+controls.%0A-+%5B+%5D+Full+%60make+check-web%60+%28type+checking%2C+lint%2C+unit+suite%2C+React+Doctor%29.+A+frozen+filtered+workspace+dependency+installation+was+attempted+and+failed+with+ENOSPC.+The+repository+dependency+guard+previously+reported+ERR_PNPM_VERIFY_DEPS_BEFORE_RUN%3B+it+was+not+disabled.+The+full+Web+gate+remains+unexecuted.%0A%0A%23%23+Boundary%0A%0ACancellation+after+an+attempted+command+retains+the+existing+idempotent+replay+semantics%2C+since+the+server+may+already+have+committed+the+message.+No+API+or+dependency+change.+Updated+the+Web+ownership+instructions.%0A) · [查看已发布提交](https://github.com/Afloat16/linger/commit/4c98c02e041674f953af5a2ed3403666eb14b251)

专项验证通过；Web 完整门禁受 ENOSPC 阻塞。

## L18

**麦克风超时后停止迟到音轨并终止本次重试**

`fix(web): retire timed-out microphone acquisition`

[打开预填 PR](https://github.com/simplexai-labs/linger/compare/main...Afloat16:afloat16/fix-web-microphone-timeout-cleanup-20261207?quick_pull=1&title=fix%28web%29%3A+retire+timed-out+microphone+acquisition&body=%23%23+What+and+why%0A%0AThe+microphone+opening+deadline+rejects+the+public+promise+but+does+not+retire+the+underlying+acquisition.+A+track+granted+later+can+remain+recording%2C+and+a+late+browser+AbortError+can+start+another+attempt+after+the+deadline.+Use+an+internal+attempt+signal+so+timeout+cleanup+stops+late+tracks+and+prevents+retries+without+aborting+the+caller-owned+signal.%0A%0A%23%23+How+it+was+verified%0A%0A-+Base%3A+%605d3a4d3367e1363b997ce838d80f6e2167d7e1e9%60.%0A-+The+late-track+and+late-retry+cases+both+fail+on+the+base.+All+ten+existing+and+new+microphone+connection+tests+pass+in+an+isolated+Vitest+harness+using+the+production+connection+helper+and+the+existing+LiveKit+transport+seam.+Formatting+and+git+diff+--check+pass.%0A-+Environment%3A+Node.js+24.22.3+on+Linux%3B+repository+engines+request+Node.js+26.5.0.%0A-+%5Bx%5D+Focused+production-module+regression+checks%2C+including+base+negative+controls.%0A-+%5B+%5D+Full+%60make+check-web%60+%28type+checking%2C+lint%2C+unit+suite%2C+React+Doctor%29.+A+frozen+filtered+workspace+dependency+installation+was+attempted+and+failed+with+ENOSPC.+The+repository+dependency+guard+previously+reported+ERR_PNPM_VERIFY_DEPS_BEFORE_RUN%3B+it+was+not+disabled.+The+full+Web+gate+remains+unexecuted.%0A%0A%23%23+Boundary%0A%0AThe+30-second+deadline+and+successful+acquisition+behavior+stay+the+same.+This+addresses+acquisition+resource+cleanup%2C+separate+from+the+ASR+startup+reporting+and+retry+bounds+in+%231008.+Updated+the+Web+ownership+instructions.%0A) · [查看已发布提交](https://github.com/Afloat16/linger/commit/58ff46fea0a78ef29abbc5bec8a7b5101c2d35ff)

专项验证通过；Web 完整门禁受 ENOSPC 阻塞。

## L19

**混合拖入目录和虚拟文件时保留全部可获取文件**

`fix(web): preserve files in mixed directory drops`

[打开预填 PR](https://github.com/simplexai-labs/linger/compare/main...Afloat16:afloat16/fix-web-mixed-file-drops-20261207?quick_pull=1&title=fix%28web%29%3A+preserve+files+in+mixed+directory+drops&body=%23%23+What+and+why%0A%0AWhen+a+dropped+batch+contains+any+filesystem+entry%2C+the+Library+currently+omits+files+available+only+through+DataTransferItem.getAsFile%28%29.+Snapshot+each+item+as+an+entry+or+a+file+while+the+drop+is+dispatching%2C+and+include+both+in+the+upload+batch+without+uploading+directory+stubs.%0A%0A%23%23+How+it+was+verified%0A%0A-+Base%3A+%605d3a4d3367e1363b997ce838d80f6e2167d7e1e9%60.%0A-+The+mixed-drop+case+loses+the+ordinary+file+on+the+base.+All+three+tests+pass+with+the+production+reader+in+an+isolated+Vitest+harness%3A+mixed+entries+and+files%2C+no+duplication+of+entry-backed+files%2C+and+the+FileList-only+fallback.+Formatting+and+git+diff+--check+pass.%0A-+Environment%3A+Node.js+24.22.3+on+Linux%3B+repository+engines+request+Node.js+26.5.0.%0A-+%5Bx%5D+Focused+production-module+regression+checks%2C+including+base+negative+controls.%0A-+%5B+%5D+Full+%60make+check-web%60+%28type+checking%2C+lint%2C+unit+suite%2C+React+Doctor%29.+A+frozen+filtered+workspace+dependency+installation+was+attempted+and+failed+with+ENOSPC.+The+repository+dependency+guard+previously+reported+ERR_PNPM_VERIFY_DEPS_BEFORE_RUN%3B+it+was+not+disabled.+The+full+Web+gate+remains+unexecuted.%0A%0A%23%23+Boundary%0A%0AHidden-file+filtering+and+recursive+folder+structure+are+retained.+No+upload+API+or+queue-lifetime+change.+Updated+the+Library+ownership+instructions.%0A) · [查看已发布提交](https://github.com/Afloat16/linger/commit/e29ab7f642c60aea18ebe32c9807ba590d53fd5f)

专项验证通过；Web 完整门禁受 ENOSPC 阻塞。

## L20

**CSV 预览保留跨分块的 UTF-8 字符**

`fix(web): preserve UTF-8 across CSV preview chunks`

[打开预填 PR](https://github.com/simplexai-labs/linger/compare/main...Afloat16:afloat16/fix-web-csv-preview-utf8-chunks-20261207?quick_pull=1&title=fix%28web%29%3A+preserve+UTF-8+across+CSV+preview+chunks&body=%23%23+What+and+why%0A%0APapaParse+file+chunks+are+decoded+independently%2C+so+a+valid+UTF-8+character+spanning+the+256+KiB+read+boundary+becomes+replacement+characters+in+a+CSV+preview.+Decode+the+already+capped+preview+once+in+the+worker%2C+then+keep+chunked+parsing+and+the+existing+row+and+cell+limits.%0A%0A%23%23+How+it+was+verified%0A%0A-+Base%3A+%605d3a4d3367e1363b997ce838d80f6e2167d7e1e9%60.%0A-+The+base+visibly+corrupts+each+of+the+new+two-%2C+three-%2C+and+four-byte+character+cases.+All+six+worker+tests+pass+using+the+real+pinned+PapaParse+5.5.4+and+production+worker+in+an+isolated+Vitest+harness.+Existing+malformed-input%2C+oversized-cell%2C+and+row-limit+controls+pass.+Formatting+and+git+diff+--check+pass.%0A-+Environment%3A+Node.js+24.22.3+on+Linux%3B+repository+engines+request+Node.js+26.5.0.%0A-+%5Bx%5D+Focused+production-module+regression+checks%2C+including+base+negative+controls.%0A-+%5B+%5D+Full+%60make+check-web%60+%28type+checking%2C+lint%2C+unit+suite%2C+React+Doctor%29.+A+frozen+filtered+workspace+dependency+installation+was+attempted+and+failed+with+ENOSPC.+The+repository+dependency+guard+previously+reported+ERR_PNPM_VERIFY_DEPS_BEFORE_RUN%3B+it+was+not+disabled.+The+full+Web+gate+remains+unexecuted.%0A%0A%23%23+Boundary%0A%0AInput+remains+capped+at+5+MiB.+Decoding+adds+one+bounded+text+buffer+inside+the+existing+worker%3B+no+UI-thread+parsing+or+dependency+change.+The+earlier+charset-import+and+output-budget+PRs+affect+server+conversion%2C+not+browser+preview+byte+chunks.+Updated+the+Web+ownership+instructions.%0A) · [查看已发布提交](https://github.com/Afloat16/linger/commit/8b040048f221388bb31fa8a9f7aef493b9f72452)

专项验证通过；Web 完整门禁受 ENOSPC 阻塞。
