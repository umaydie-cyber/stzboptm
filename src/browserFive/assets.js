// The verified loader owns the atomic installation. No remote fallback or telemetry.
export async function asset(name){
    const data=globalThis.fiveData?.[name]
    if(!data||(data.engineVersion??data.engine)!==__FIVE_ENGINE__)throw Error('资源不兼容，请重新检查版本。')
    return {data,hit:globalThis.fiveData.hit}
}
