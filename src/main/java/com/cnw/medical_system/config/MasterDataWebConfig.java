package com.cnw.medical_system.config;

import com.cnw.medical_system.security.MasterDataAuthorizationInterceptor;
import com.cnw.medical_system.security.EndpointPermissionInterceptor;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

@Configuration
public class MasterDataWebConfig implements WebMvcConfigurer {
    private final MasterDataAuthorizationInterceptor authorization;
    private final EndpointPermissionInterceptor endpointPermissions;
    public MasterDataWebConfig(MasterDataAuthorizationInterceptor authorization, EndpointPermissionInterceptor endpointPermissions) {
        this.authorization = authorization;
        this.endpointPermissions = endpointPermissions;
    }
    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(endpointPermissions);
        registry.addInterceptor(authorization).addPathPatterns("/branches", "/branches/**", "/departments", "/departments/**", "/rooms", "/rooms/**", "/templates", "/templates/**");
    }
}
