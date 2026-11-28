const handler=require('../../api/spark.js');
exports.handler=async function(event){
  const query=new URLSearchParams(event.queryStringParameters || {});
  const req={
    method:event.httpMethod,
    url:'/api/spark?'+query.toString(),
    headers:event.headers || {},
    body:event.isBase64Encoded ? Buffer.from(event.body,'base64').toString('utf8') : event.body
  };
  const result={statusCode:200,headers:{},body:''};
  const res={
    setHeader(k,v){result.headers[k]=v;},
    status(code){result.statusCode=code;return this;},
    send(value){result.body=value;return this;},
    json(value){result.headers['Content-Type']='application/json';result.body=JSON.stringify(value);return this;}
  };
  await handler(req,res);
  return result;
};
