const { test } = require("node:test");
const assert = require("node:assert/strict");
const AliyunSMS = require("../../../server/notification-providers/aliyun-sms");

test("Aliyun SMS preserves signed form values without sending a message", async () => {
    const provider = new AliyunSMS();
    const template = JSON.stringify({ name: "服务 A+B & C", msg: "100% / OK" });
    const notification = {
        signName: "测试 + &",
        templateCode: "fixture",
        phonenumber: "+123",
        accessKeyId: "fixture",
        secretAccessKey: "fixture",
    };
    let body;
    provider.getAxiosConfigWithProxy = (config) => ({
        ...config,
        adapter: async (request) => {
            body = request.data;
            return { status: 200, data: { Message: "OK" } };
        },
    });

    await provider.sendSms(notification, template);
    const { Signature, ...params } = Object.fromEntries(new URLSearchParams(body));
    assert.equal(params.PhoneNumbers, notification.phonenumber);
    assert.equal(params.SignName, notification.signName);
    assert.equal(params.TemplateParam, template);
    assert.equal(Signature, provider.sign(params, notification.secretAccessKey));
});
